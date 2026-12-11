import { readFileSync, writeFileSync } from "node:fs";
// 归档到 tools/ 后改用绝对路径，用法：node tools/extract.mjs（任意 cwd 均可）
const ROOT = "D:/projects/jungle-cabin";
const html = readFileSync(`${ROOT}/index.html`, "utf8");
const start = html.indexOf("<script>/* three.js");
const s = html.indexOf(">", start) + 1;
const e = html.indexOf("</script>", s);
const code = html.slice(s, e);
writeFileSync(`${ROOT}/tools/_extracted.js`, code, "utf8");
console.log("提取长度:", code.length, " 起始行:", html.slice(0, s).split("\n").length);
console.log("是否含 </script:", code.includes("</script"));
console.log("是否含 <!--:", code.includes("<!--"));
console.log("是否含 <\\/:", code.includes("<\\/"));
