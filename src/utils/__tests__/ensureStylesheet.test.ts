// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureThemeStyles } from "../ensureStylesheet";

const links = () => Array.from(document.querySelectorAll<HTMLLinkElement>("link"));

function addMainStylesheet() {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.setAttribute("crossorigin", "");
  link.href = "/assets/index-abc.css";
  document.head.append(link);
  return link;
}

/** 模拟样式到手：真实页面里是样式表带来的变量。 */
const applyStyles = () => document.documentElement.style.setProperty("--bg-0", "#000");

describe("ensureThemeStyles", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.head.replaceChildren();
    document.documentElement.removeAttribute("style");
  });

  it("样式已经在了就不动", async () => {
    addMainStylesheet();
    applyStyles();
    await ensureThemeStyles();
    expect(links()).toHaveLength(1);
  });

  it("没有主样式表（开发环境）直接返回", async () => {
    await ensureThemeStyles();
    expect(links()).toHaveLength(0);
  });

  it("失败后立刻换地址重取，取到就停，位置紧跟原来那条", async () => {
    addMainStylesheet();
    const hostStyle = document.createElement("style");
    document.head.append(hostStyle);

    const done = ensureThemeStyles();
    const retry = links()[1]!;
    expect(retry.href).toContain("/assets/index-abc.css?retry=1");
    expect(retry.getAttribute("crossorigin")).toBe("");
    expect(retry.nextElementSibling).toBe(hostStyle);

    applyStyles();
    retry.dispatchEvent(new Event("load"));
    await done;
    expect(links()).toHaveLength(2);
  });

  it("连续失败按间隔再试，全失败也会返回", async () => {
    addMainStylesheet();
    const done = ensureThemeStyles();
    links()[1]!.dispatchEvent(new Event("error"));
    await vi.advanceTimersByTimeAsync(999);
    expect(links()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(links()[1]!.href).toContain("retry=2");
    links()[1]!.dispatchEvent(new Event("error"));
    await vi.advanceTimersByTimeAsync(2_500);
    expect(links()[1]!.href).toContain("retry=3");
    links()[1]!.dispatchEvent(new Event("error"));
    await done;
    expect(links()).toHaveLength(1);
  });

  it("重取的连接挂住时到点放弃，不会一直等", async () => {
    addMainStylesheet();
    const done = ensureThemeStyles();
    await vi.advanceTimersByTimeAsync(5_000 * 3 + 1_000 + 2_500);
    await done;
    expect(links()).toHaveLength(1);
  });
});
