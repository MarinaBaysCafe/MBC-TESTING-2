const loading = new Map();

/** Load a classic script once. Resolves when the file has run. */
export function loadScript(src) {
  if (!loading.has(src)) {
    loading.set(
      src,
      new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.async = true;
        s.onload = resolve;
        s.onerror = () => {
          loading.delete(src);
          reject(new Error("Could not load " + src));
        };
        document.head.appendChild(s);
      })
    );
  }
  return loading.get(src);
}
