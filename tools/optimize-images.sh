#!/bin/bash
set -euo pipefail

if ! command -v avifenc > /dev/null 2>&1; then
    echo "需要 avifenc：brew install libavif" >&2
    exit 1
fi
if ! command -v python3 > /dev/null 2>&1; then
    echo "需要 python3：brew install python" >&2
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
    check_status=0
    python3 -I "${repo_dir}/tools/check-avif.py" "${temp_file}" || check_status="${?}"
    if [[ "${check_status}" -ne 0 ]]; then
        if [[ "${check_status}" -eq 10 ]]; then
            echo "不支援的 AVIF（grid／clap）：${source_file}" >&2
        else
            echo "AVIF 檢查失敗（exit ${check_status}）：${source_file}" >&2
        fi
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
done < <(
    find "${image_dir}" "${repo_dir}/source/images/avatar.png" -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' \) -print0
    # 只列設定中實際使用的獎項：足夠小就用原圖，其餘使用已產生的縮圖。
    node "${repo_dir}/tools/prepare-sidebar-images.mjs" --list-avif-inputs
)
