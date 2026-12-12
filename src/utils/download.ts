/**
 * 把 Blob 交给浏览器下载。
 *
 * 用临时 `<a download>` 而不是 `window.open(blobUrl)`：
 * 后者仍会打开一个预览页，用户还得再点一次保存；`download` 直接落文件。
 */
export function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
