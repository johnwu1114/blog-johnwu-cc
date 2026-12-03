#!/bin/bash
set -euo pipefail

if ! command -v avifenc > /dev/null 2>&1; then
    echo "需要 avifenc：brew install libavif" >&2
    exit 1
fi

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
image_dir="${repo_dir}/source/images/b"
temp_dir=""
temp_file=""
trap 'if [[ -n "${temp_file}" ]]; then rm -f "${temp_file}"; rmdir "${temp_dir}"; fi' EXIT

# 用 avifenc 保留原尺寸；只重建缺少或過期的 AVIF，並排除 grid／clap 與較大的產物。
while IFS= read -r -d '' source_file; do
    target_file="${source_file%.*}.avif"
    if [[ -f "${target_file}" && ! "${source_file}" -nt "${target_file}" ]]; then
        continue
    fi
    temp_dir="$(mktemp -d "${target_file}.XXXXXX")"
    temp_file="${temp_dir}/image.avif"
    avifenc -q 60 --yuv 444 -s 6 -j all "${source_file}" "${temp_file}" > /dev/null
    if ! python3 -I -c 'import sys
with open(sys.argv[1], "rb") as image:
    header = image.read(4096)
sys.exit(1 if b"grid" in header or b"clap" in header else 0)
' "${temp_file}"; then
        echo "不支援的 AVIF（grid／clap）：${source_file}" >&2
        exit 1
    fi
    source_size="$(wc -c < "${source_file}")"
    avif_size="$(wc -c < "${temp_file}")"
    if [[ "${avif_size}" -ge "${source_size}" ]]; then
        rm -f "${temp_file}" "${target_file}"
        echo "略過（AVIF 不比原檔小）：${source_file}"
    else
        mv "${temp_file}" "${target_file}"
        echo "已產生 ${target_file}"
    fi
    rmdir "${temp_dir}"
    temp_file=""
done < <(find "${image_dir}" -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' \) -print0)
