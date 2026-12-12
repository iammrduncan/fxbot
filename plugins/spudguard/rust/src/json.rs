//! A bounded JSON codec for both sides of the door. Sorted object keys and
//! compact output. Integers never pass through floating point.
use crate::Result;
use std::collections::BTreeMap;
use std::fmt::Write;
use std::iter::Peekable;
use std::str::Chars;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Json {
    Null,
    Bool(bool),
    Number(String),
    String(String),
    Array(Vec<Json>),
    Object(BTreeMap<String, Json>),
}

impl From<bool> for Json {
    fn from(value: bool) -> Self {
        Self::Bool(value)
    }
}

impl From<&str> for Json {
    fn from(value: &str) -> Self {
        Self::String(value.to_owned())
    }
}

impl From<String> for Json {
    fn from(value: String) -> Self {
        Self::String(value)
    }
}

macro_rules! integer {
    ($($t:ty),*) => {$(
        impl From<$t> for Json {
            fn from(value: $t) -> Self {
                Self::Number(value.to_string())
            }
        }
    )*};
}

integer!(i32, u32, u64, usize);

pub fn object<const N: usize>(fields: [(&str, Json); N]) -> Json {
    Json::Object(fields.into_iter().map(|(k, v)| (k.to_owned(), v)).collect())
}

impl Json {
    pub fn get(&self, key: &str) -> Option<&Json> {
        match self {
            Self::Object(obj) => obj.get(key),
            _ => None,
        }
    }

    pub fn str(&self) -> Option<&str> {
        match self {
            Self::String(s) => Some(s),
            _ => None,
        }
    }

    pub fn array(&self) -> Option<&[Json]> {
        match self {
            Self::Array(values) => Some(values),
            _ => None,
        }
    }

    pub fn bool(&self) -> Option<bool> {
        match self {
            Self::Bool(value) => Some(*value),
            _ => None,
        }
    }

    pub fn uint(&self) -> Option<u64> {
        match self {
            Self::Number(s) => s.parse().ok(),
            _ => None,
        }
    }

    pub fn encode(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }

    fn write(&self, out: &mut String) {
        match self {
            Self::Null => out.push_str("null"),
            Self::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
            Self::Number(n) => out.push_str(n),
            Self::String(s) => quote(out, s),
            Self::Array(values) => {
                out.push('[');
                for (i, value) in values.iter().enumerate() {
                    if i != 0 {
                        out.push(',');
                    }
                    value.write(out);
                }
                out.push(']');
            }
            Self::Object(obj) => {
                out.push('{');
                for (i, (key, value)) in obj.iter().enumerate() {
                    if i != 0 {
                        out.push(',');
                    }
                    quote(out, key);
                    out.push(':');
                    value.write(out);
                }
                out.push('}');
            }
        }
    }
}

fn quote(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            c if c.is_control() => write!(out, "\\u{:04x}", c as u32).unwrap(),
            _ => out.push(c),
        }
    }
    out.push('"');
}

const INVALID: &str = "Invalid JSON";
const LIMIT: &str = "JSON exceeds limits";

pub fn parse(input: &str) -> Result<Json> {
    if input.len() > crate::MAX_OUTPUT {
        return Err(LIMIT);
    }
    let mut parser = Parser {
        chars: input.chars().peekable(),
        remaining: 65536,
    };
    let value = parser.value(0)?;
    parser.space();
    if parser.chars.next().is_some() {
        return Err(INVALID);
    }
    Ok(value)
}

struct Parser<'a> {
    chars: Peekable<Chars<'a>>,
    remaining: usize,
}

impl Parser<'_> {
    fn space(&mut self) {
        while self
            .chars
            .next_if(|c| matches!(c, ' ' | '\t' | '\r' | '\n'))
            .is_some()
        {}
    }

    fn take(&mut self, c: char) -> bool {
        self.chars.next_if_eq(&c).is_some()
    }

    fn exact(&mut self, rest: &str) -> Result<()> {
        if rest.chars().all(|c| self.take(c)) {
            Ok(())
        } else {
            Err(INVALID)
        }
    }

    fn value(&mut self, depth: u8) -> Result<Json> {
        if depth > 32 || self.remaining == 0 {
            return Err(LIMIT);
        }
        self.remaining -= 1;
        self.space();
        let c = self.chars.next().ok_or(INVALID)?;
        match c {
            'n' => self.exact("ull").map(|_| Json::Null),
            't' => self.exact("rue").map(|_| true.into()),
            'f' => self.exact("alse").map(|_| false.into()),
            '"' => self.string().map(Json::String),
            '-' | '0'..='9' => self.number(c),
            '{' => {
                let mut fields = BTreeMap::new();
                self.space();
                if !self.take('}') {
                    loop {
                        self.space();
                        self.exact("\"")?;
                        let key = self.string()?;
                        self.space();
                        self.exact(":")?;
                        if fields.insert(key, self.value(depth + 1)?).is_some() {
                            return Err("Duplicate JSON member");
                        }
                        self.space();
                        if self.take('}') {
                            break;
                        }
                        self.exact(",")?;
                    }
                }
                Ok(Json::Object(fields))
            }
            '[' => {
                let mut list = Vec::new();
                self.space();
                if !self.take(']') {
                    loop {
                        list.push(self.value(depth + 1)?);
                        self.space();
                        if self.take(']') {
                            break;
                        }
                        self.exact(",")?;
                    }
                }
                Ok(Json::Array(list))
            }
            _ => Err(INVALID),
        }
    }

    fn hex_unit(&mut self) -> Result<u16> {
        let mut n = 0;
        for _ in 0..4 {
            let digit = self
                .chars
                .next()
                .and_then(|c| c.to_digit(16))
                .ok_or(INVALID)?;
            n = n * 16 + digit as u16;
        }
        Ok(n)
    }

    fn string(&mut self) -> Result<String> {
        let mut s = String::new();
        loop {
            let c = match self.chars.next().ok_or(INVALID)? {
                '"' => return Ok(s),
                c if c.is_control() => return Err(INVALID),
                '\\' => match self.chars.next().ok_or(INVALID)? {
                    c @ ('"' | '\\' | '/') => c,
                    'b' => '\u{8}',
                    'f' => '\u{c}',
                    'n' => '\n',
                    'r' => '\r',
                    't' => '\t',
                    'u' => {
                        let first = self.hex_unit()?;
                        let mut code = first as u32;
                        if (0xd800..=0xdbff).contains(&first) {
                            self.exact("\\u")?;
                            let next = self.hex_unit()?;
                            if !(0xdc00..=0xdfff).contains(&next) {
                                return Err(INVALID);
                            }
                            code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00) as u32;
                        }
                        char::from_u32(code).ok_or(INVALID)?
                    }
                    _ => return Err(INVALID),
                },
                c => c,
            };
            s.push(c);
            if s.len() > 65536 {
                return Err(LIMIT);
            }
        }
    }

    fn digits(&mut self, s: &mut String) -> Result<()> {
        while let Some(c) = self.chars.next_if(char::is_ascii_digit) {
            s.push(c);
            if s.len() > 64 {
                return Err(LIMIT);
            }
        }
        Ok(())
    }

    fn number(&mut self, first: char) -> Result<Json> {
        let mut s = first.to_string();
        if first == '-' {
            s.push(self.chars.next_if(char::is_ascii_digit).ok_or(INVALID)?);
        }
        if !s.ends_with('0') {
            self.digits(&mut s)?;
        }
        if self.take('.') {
            s.push('.');
            s.push(self.chars.next_if(char::is_ascii_digit).ok_or(INVALID)?);
            self.digits(&mut s)?;
        }
        if let Some(e) = self.chars.next_if(|c| matches!(c, 'e' | 'E')) {
            s.push(e);
            if let Some(sign) = self.chars.next_if(|c| matches!(c, '+' | '-')) {
                s.push(sign);
            }
            s.push(self.chars.next_if(char::is_ascii_digit).ok_or(INVALID)?);
            self.digits(&mut s)?;
        }
        if s.contains(['.', 'e', 'E']) {
            let n = s.parse::<f64>().map_err(|_| INVALID)?;
            if !n.is_finite() {
                return Err(INVALID);
            }
            // Keep the float marker so integer-only settings reject 1.0.
            s = format!("{n:?}");
        }
        Ok(Json::Number(s))
    }
}
