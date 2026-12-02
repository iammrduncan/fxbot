#!/usr/bin/env bash
# Builds fxbot's app archive for one target, out/app/fxbot-<version>-<target>.tar.gz, which unpacks to <version>/ with
# node/, app/, postgres/, llama/, computer/, and on a Mac lima/ (docs/_completed/phases/mac-support.md). The release
# workflow runs it on a runner of the target's own OS and CPU, and a check runs it the same way. On Linux, pgvector and
# llama-server are built on Debian 12, in a container, with podman or docker, so they need nothing newer than Debian
# 12's glibc, as Postgres's own build does. llama-server is built with gcc 14's image of Debian 12, since Debian's gcc
# 12 doesn't know its armv9.2 variant. A Mac's needs Xcode's tools and Go. Last, it starts the archive once: fxbot
# answers, and pgvector loads. FXBOT_BUILD_VERSION names the version, for checks; FXBOT_BUILD_CACHE keeps the downloads.
set -euo pipefail

target=${1:?name a target: darwin-arm64, darwin-x64, linux-x64, or linux-arm64}
root=$(cd "$(dirname "$0")/../.." && pwd)
version=${FXBOT_BUILD_VERSION:-$(node -p 'require(process.argv[1]).version' "$root/package.json")}
out=$root/out/app
cache=${FXBOT_BUILD_CACHE:-$out/cache}
work=$out/work/$target
stage=$work/$version

# What it's made of. Each download is checked against its SHA-256, and each source against its commit.
node_version=24.22.3
pg_version=17.12.0
pgvector=(v0.8.7 f37c13f68b57d2c3472b2214fbcff699d6d34876)
llama=(b12032 dde879bc4f954b809892fd0d660515f42536394a)
lima=(v2.3.0 800a96b14e96b5d2ceb20ab2602147c1e79224ea)
case $target in
  darwin-arm64)
    os=darwin cpu=arm64 triple=aarch64-apple-darwin guest=aarch64
    node_sum=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd
    pg_sum=2f752033b208f9a6a12ef64a9ee23bf19149cff160841980db1e221bf7d24809
    llama_sum=00468fe833eb000b78a748122f5921b6c7b07dc82331a8d0c68196c69cb26382
    ;;
  darwin-x64)
    os=darwin cpu=x64 triple=x86_64-apple-darwin guest=x86_64
    node_sum=977614af0504c81045e7fd85596dbca0e5f951b96681516dadafedcca8c447f7
    pg_sum=34ba0eca0f15776b4ab9a07b2decc6fb0b1910a57870ad7d7dacb7399b43c9bd
    llama_sum=291d99f3b6f45f67f73afe5381540f29928840a1a14d9c19d6595bd649a035fc
    ;;
  linux-x64)
    os=linux cpu=x64 triple=x86_64-unknown-linux-gnu
    node_sum=4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb
    pg_sum=af316b6e42266ec0a153bdc9194e0b1b5f12c9ce4f0b13d9a96dfca77d9aaecc
    ;;
  linux-arm64)
    os=linux cpu=arm64 triple=aarch64-unknown-linux-gnu
    node_sum=6e51a2ada00f0011cc266f65d98922b403d7ad88f809ca2aa615a5fe1ce6e86c
    pg_sum=9b3ca376cbdecb297711f9b09bfe834ae0f7c231042de58b7cb4bb2c0a526301
    ;;
  *) echo "build.sh: no such target: $target" >&2 && exit 1 ;;
esac
# What's built on a Mac runs on macOS 15, the archive's floor, whatever macOS builds it.
[ "$os" = linux ] || export MACOSX_DEPLOYMENT_TARGET=15.0
here_os=$(uname -s | tr '[:upper:]' '[:lower:]')
here_cpu=$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')
[ "$here_os-$here_cpu" = "$target" ] || { echo "build.sh: $target builds on $target, and this is $here_os-$here_cpu." >&2 && exit 1; }

sum() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1; }
fetch() {
  local file=$cache/${1##*/}
  if [ ! -f "$file" ] || [ "$(sum "$file")" != "$2" ]; then curl -fsSL "$1" -o "$file.part" && mv "$file.part" "$file"; fi
  [ "$(sum "$file")" = "$2" ] || { echo "build.sh: $1 didn't match its SHA-256" >&2 && exit 1; }
  echo "$file"
}
source_at() { # repository, tag, commit, folder
  rm -rf "$4"
  git clone -q --depth 1 --branch "$2" "https://github.com/$1" "$4" 2>/dev/null
  [ "$(git -C "$4" rev-parse HEAD)" = "$3" ] || { echo "build.sh: $1's $2 isn't commit $3" >&2 && exit 1; }
}
engine() { if command -v podman >/dev/null; then podman "$@"; else docker "$@"; fi; }

rm -rf "$work"
mkdir -p "$cache" "$stage"/{node/bin,app,postgres,llama,computer}
echo "Building fxbot $version for $target"

# Node, without npm, corepack, and headers.
ext=$([ "$os" = linux ] && echo tar.xz || echo tar.gz)
tar -xf "$(fetch "https://nodejs.org/dist/v$node_version/node-v$node_version-$os-$cpu.$ext" "$node_sum")" -C "$work"
cp "$work/node-v$node_version-$os-$cpu/bin/node" "$stage/node/bin/node"
cp "$work/node-v$node_version-$os-$cpu/LICENSE" "$stage/node/LICENSE"

# Postgres, with pgvector built against it, then trimmed to what fxbot runs: no JIT, no PL/Python, Perl, or Tcl, no
# headers or static libraries.
tar -xzf "$(fetch "https://github.com/theseus-rs/postgresql-binaries/releases/download/$pg_version/postgresql-$pg_version-$triple.tar.gz" "$pg_sum")" -C "$work"
pg=$work/postgresql-$pg_version-$triple
source_at pgvector/pgvector "${pgvector[0]}" "${pgvector[1]}" "$work/pgvector"
if [ "$os" = linux ]; then
  engine run --rm -v "$work:/work" docker.io/library/debian:12 bash -c "
    apt-get update -qq && apt-get install -y -qq --no-install-recommends gcc make libc6-dev >/dev/null &&
    make -s -C /work/pgvector with_llvm=no PG_CONFIG=/work/${pg##*/}/bin/pg_config &&
    make -s -C /work/pgvector with_llvm=no PG_CONFIG=/work/${pg##*/}/bin/pg_config install"
else
  # The archive's pg_config names the Xcode it was built with.
  make -s -C "$work/pgvector" with_llvm=no PG_CONFIG="$pg/bin/pg_config" PG_SYSROOT="$(xcrun --show-sdk-path)"
  make -s -C "$work/pgvector" with_llvm=no PG_CONFIG="$pg/bin/pg_config" PG_SYSROOT="$(xcrun --show-sdk-path)" install
fi
mkdir -p "$stage/postgres/bin"
for program in postgres initdb pg_ctl pg_dump pg_restore psql; do cp "$pg/bin/$program" "$stage/postgres/bin/"; done
cp -R "$pg/lib" "$pg/share" "$stage/postgres/"
cp "$pg/LICENSE" "$stage/postgres/LICENSE"
(
  cd "$stage/postgres/lib"
  rm -rf pgxs pkgconfig python3* bitcode postgresql/pgxs ./*.a
  rm -f ./*python* ./*plperl* ./*pltcl* ./*llvm* ./*LLVM* libecpg* libpgtypes*
)

# llama.cpp's embedder. A Mac's is llama.cpp's own build. Linux's is built here, needing nothing from the system:
# no OpenMP, no curl, libstdc++ inside, and a CPU variant for each kind of CPU, picked when it runs. fxbot runs it with
# no web UI, so none is downloaded.
if [ "$os" = darwin ]; then
  tar -xzf "$(fetch "https://github.com/ggml-org/llama.cpp/releases/download/${llama[0]}/llama-${llama[0]}-bin-macos-$cpu.tar.gz" "$llama_sum")" -C "$work"
  # b12032's archive has llama-server at the top of its folder, not in a bin/.
  server=$(find "$work/llama-${llama[0]}" -name llama-server -type f | head -n 1)
  [ -n "$server" ] || { echo "build.sh: llama.cpp's archive has no llama-server" >&2 && exit 1; }
  bin=$(dirname "$server")
  cp -P "$bin/llama-server" "$bin"/*.dylib "$bin/LICENSE" "$stage/llama/"
else
  source_at ggml-org/llama.cpp "${llama[0]}" "${llama[1]}" "$work/llama.cpp"
  engine run --rm -v "$work/llama.cpp:/src" docker.io/library/gcc:14-bookworm bash -c "
    apt-get update -qq && apt-get install -y -qq --no-install-recommends cmake >/dev/null &&
    cmake -S /src -B /src/build -DCMAKE_C_COMPILER=/usr/local/bin/gcc -DCMAKE_CXX_COMPILER=/usr/local/bin/g++ \
      -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=ON -DGGML_NATIVE=OFF -DGGML_BACKEND_DL=ON \
      -DGGML_CPU_ALL_VARIANTS=ON -DGGML_OPENMP=OFF -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF \
      -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DCMAKE_INSTALL_RPATH='\$ORIGIN' -DCMAKE_BUILD_WITH_INSTALL_RPATH=ON \
      -DCMAKE_EXE_LINKER_FLAGS='-static-libstdc++ -static-libgcc' -DCMAKE_SHARED_LINKER_FLAGS='-static-libstdc++ -static-libgcc' \
      -DCMAKE_MODULE_LINKER_FLAGS='-static-libstdc++ -static-libgcc' >/dev/null &&
    cmake --build /src/build --target llama-server -j \$(nproc) >/dev/null"
  cp -P "$work/llama.cpp/build/bin/llama-server" "$work/llama.cpp/build/bin/"*.so* "$stage/llama/"
  cp "$work/llama.cpp/LICENSE" "$stage/llama/"
fi

# Lima, for the Mac's computer: limactl and the guest agent for this Mac's CPU, built from Lima's tag, since Lima's own
# build needs macOS 26. Lima's make signs limactl with the virtualization entitlement.
if [ "$os" = darwin ]; then
  source_at lima-vm/lima "${lima[0]}" "${lima[1]}" "$work/lima"
  make -s -C "$work/lima" limactl "_output/share/lima/lima-guestagent.Linux-$guest.gz"
  mkdir -p "$stage/lima/bin" "$stage/lima/share/lima"
  cp "$work/lima/_output/bin/limactl" "$stage/lima/bin/"
  cp "$work/lima/_output/share/lima/lima-guestagent.Linux-$guest.gz" "$stage/lima/share/lima/"
  cp "$work/lima/LICENSE" "$stage/lima/"
fi

# fxbot: the server and the SDK as source, their production packages for this OS and CPU, and the built page.
[ -d "$root/packages/ui/dist" ] || (cd "$root" && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent)
app=$stage/app
mkdir -p "$app/packages/ui" "$app/packages/website" "$app/deploy/app"
cp "$root/package.json" "$root/package-lock.json" "$root/LICENSE" "$app/"
# The version the server reports is package.json's, so a check's is set there too.
node -e 'const f = process.argv[1], p = JSON.parse(require("fs").readFileSync(f)); p.version = process.argv[2]; require("fs").writeFileSync(f, JSON.stringify(p, null, 2) + "\n")' "$app/package.json" "$version"
cp -R "$root/packages/sdk" "$root/packages/server" "$app/packages/"
rm -rf "$app"/packages/*/node_modules
cp "$root/packages/ui/package.json" "$app/packages/ui/"
cp -R "$root/packages/ui/dist" "$app/packages/ui/"
cp "$root/packages/website/package.json" "$app/packages/website/"
cp "$root/deploy/app/fxbot.ts" "$app/deploy/app/"
libc=()
[ "$os" = darwin ] || libc=(--libc=glibc)
# A Mac's bash, 3.2, takes an empty array for an unset one under set -u.
(cd "$app" && npm ci --omit=dev -w @fxbot/server --no-audit --no-fund --loglevel=error --os="$os" --cpu="$cpu" ${libc[@]+"${libc[@]}"})
cp "$root/plugins/computer/host/setup.sh" "$stage/computer/setup.sh"

# The archive, with no Mac metadata riding along.
file=$out/fxbot-$version-$target.tar.gz
if [ "$os" = darwin ]; then
  COPYFILE_DISABLE=1 tar --no-mac-metadata --no-xattrs -czf "$file" -C "$work" "$version"
else
  tar --no-xattrs -czf "$file" -C "$work" "$version"
fi
echo "$(sum "$file")  ${file##*/}" >"$file.sha256"
echo "Built ${file##*/}: $(du -h "$file" | cut -f 1) compressed, $(du -sh "$stage" | cut -f 1) unpacked"

# Started once, from a scratch folder: fxbot answers, and pgvector loads.
[ -z "${FXBOT_BUILD_NO_START:-}" ] || exit 0
[ "$(id -u)" -ne 0 ] || { echo "Not started: Postgres doesn't run as root." && exit 0; }
check=$work/check
mkdir -p "$check/versions"
port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
FXBOT_HOME=$check FXBOT_PORT=$port FXBOT_EMBEDDER=off "$stage/node/bin/node" "$app/deploy/app/fxbot.ts" run >"$work/check.log" 2>&1 &
started=$!
stop() {
  kill "$started" 2>/dev/null || return 0
  wait "$started" 2>/dev/null || true
}
trap stop EXIT
for _ in $(seq 120); do
  curl -fs "http://127.0.0.1:$port/api/health" >/dev/null && break
  sleep 1
done
curl -fs "http://127.0.0.1:$port/api/health" >/dev/null || { cat "$work/check.log" "$check/logs/"*.log >&2; echo "build.sh: the archive didn't answer" >&2 && exit 1; }
PGPASSWORD=$(cat "$check/db.password") "$stage/postgres/bin/psql" -h 127.0.0.1 -p "$(sed -n 4p "$check/db/postmaster.pid")" -U fxbot -d fxbot -Atc \
  "create extension if not exists vector; select extversion from pg_extension where extname = 'vector'" | tail -n 1 | sed 's/^/pgvector /'
echo "The archive answers at /api/health."
