// Liquid Glass for the Haze page: every element marked data-glass becomes
// a piece of glisse glass (https://github.com/0kzh/glisse, MIT) holding the
// same links it held before. Built once into glass.js, with React inside:
//
//   npm install glisse react react-dom esbuild
//   npx esbuild glass.src.jsx --bundle --minify --format=iife --jsx=automatic \
//     --define:process.env.NODE_ENV='"production"' --outfile=glass.js
import { createRoot } from "react-dom/client";
import { Glass } from "glisse";

for (const el of document.querySelectorAll("[data-glass]")) {
  const variant = el.dataset.glass || undefined;
  const mount = document.createElement("div");
  mount.style.display = "contents";
  const html = el.innerHTML;
  const className = el.className;
  el.replaceWith(mount);
  createRoot(mount).render(
    <Glass interactive variant={variant} className={className} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
document.documentElement.classList.add("js-glass");
