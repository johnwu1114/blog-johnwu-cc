#!/bin/bash
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
image_dir="${repo_dir}/source/images/b"
temp_dir=""
temp_file=""
trap 'if [[ -n "${temp_file}" ]]; then rm -f "${temp_file}"; rmdir "${temp_dir}"; fi' EXIT

# 保留原檔尺寸；只有缺少或過期的 AVIF 需要重建，且必須比原檔小。
while IFS= read -r -d '' source_file; do
    target_file="${source_file%.*}.avif"
    if [[ -f "${target_file}" && ! "${source_file}" -nt "${target_file}" ]]; then
        continue
    fi
    temp_dir="$(mktemp -d "${target_file}.XXXXXX")"
    temp_file="${temp_dir}/image.avif"
    sips -s format avif -s formatOptions 70 "${source_file}" --out "${temp_file}" > /dev/null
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
