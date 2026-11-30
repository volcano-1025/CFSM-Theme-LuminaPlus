/**
 * 主样式表没加载成功时自动重取。
 *
 * Worker 托管时，边缘缓存里没有的资源要现从 GitHub 取，后端和浏览器都不会重试。脚本取不到页面起不来，
 * 样式取不到却照样渲染 —— 整页没有排版，只能靠用户自己刷新（2026-11-30 站长截图）。
 *
 * 入口脚本会等 <head> 里的样式表有了结果才执行，所以走到这里时样式不在就是失败了。判断看样式里的变量，
 * 不看 `link.sheet`：Chrome 里加载失败它也不是 null（2026-11-30 实测）。
 */

/** tokens.css 里定义的变量，index.html 的首帧脚本不会设它。 */
const PROBE_VARIABLE = "--bg-0";

/** 每次重取前等多久；全部失败就照常渲染，页面没有排版但内容可读。 */
const RETRY_DELAYS_MS = [0, 1_000, 2_500];

/** 单次重取最多等多久，防止连接挂住时页面一直空白。 */
const ATTEMPT_TIMEOUT_MS = 5_000;

const STYLESHEET_SELECTOR = 'link[rel="stylesheet"][href*="assets/"]';

function hasThemeStyles(): boolean {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(PROBE_VARIABLE).trim() !== ""
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function loadReplacement(original: HTMLLinkElement, attempt: number): Promise<void> {
  return new Promise((resolve) => {
    // 克隆保留 crossorigin；带上参数换一个地址，免得浏览器直接拿刚才那次失败的结果。Worker 取文件只看路径。
    const link = original.cloneNode() as HTMLLinkElement;
    const url = new URL(original.href);
    url.searchParams.set("retry", String(attempt));
    link.href = url.href;

    let timer = 0;
    const finish = () => {
      window.clearTimeout(timer);
      link.onload = null;
      link.onerror = null;
      if (!hasThemeStyles()) link.remove();
      resolve();
    };
    link.onload = finish;
    link.onerror = finish;
    timer = window.setTimeout(finish, ATTEMPT_TIMEOUT_MS);
    // 插在原来的位置后面：后台注入的 <style> 仍排在主题样式之后，覆盖关系不变。
    original.after(link);
  });
}

/** 样式在就立刻返回；不在就重取几次。不会 reject。 */
export async function ensureThemeStyles(): Promise<void> {
  if (hasThemeStyles()) return;
  // 首页产物只有一份主样式表；开发环境样式由脚本注入，没有这种 link。
  const original = document.querySelector<HTMLLinkElement>(STYLESHEET_SELECTOR);
  if (!original) return;

  for (const [index, delay] of RETRY_DELAYS_MS.entries()) {
    if (delay > 0) await wait(delay);
    await loadReplacement(original, index + 1);
    if (hasThemeStyles()) return;
  }
}
