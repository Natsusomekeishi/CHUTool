/** 网页预览没有原生 Cookie 存储，清不了也不需要清 */
export async function clearWebViewCookies(): Promise<boolean> {
  return false;
}
