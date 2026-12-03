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
list_file=""
# trap 內 set -e 仍有效：先刪清單，再整個刪掉暫存目錄；任一步失敗都不中斷其餘清理，也不改變原本的結束碼。
cleanup() {
    if [[ -n "${list_file}" ]]; then
        rm -f "${list_file}" || true
    fi
    if [[ -n "${temp_dir}" ]]; then
        rm -rf "${temp_dir:?}" || true
    fi
}
trap cleanup EXIT

# 清單先寫進暫存檔再逐筆讀：find 或 node 失敗時 set -e 會中止整支腳本。
# 不用 process substitution，因為它會吞掉清單來源的失敗，結果只是少處理幾張圖。
list_file="$(mktemp "${TMPDIR:-/tmp}/optimize-images.XXXXXX")"
find "${image_dir}" -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' \) -print0 > "${list_file}"
# 頭像取自 _config.yml 的 avatar；獎項只列設定中實際使用的：足夠小就用原圖，其餘使用已產生的縮圖。
node "${repo_dir}/tools/prepare-sidebar-images.mjs" --list-avif-inputs >> "${list_file}"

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
    temp_dir=""
    temp_file=""
done < "${list_file}"
