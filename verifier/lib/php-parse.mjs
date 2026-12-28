// 纯 Node 的 PHP 配置解析器（离线运行时自检用，零依赖）
// 只解析配置型 PHP：return [ ... ]; 数组字面量 + 简单变量 env('KEY','default')。
// 目的：把 config/*.php 解析成结构化对象，供诊断引擎执行语义规则（不是 grep 字符串）。

export function stripPhpComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "'" || c === '"') {
      const quote = c;
      out += c;
      i++;
      while (i < n) {
        const ch = src[i];
        out += ch;
        if (ch === '\\' && i + 1 < n) {
          out += src[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (ch === quote) break;
      }
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

// 解析 PHP 字符串字面量内容（去掉引号与转义）
function unquote(raw) {
  const q = raw[0];
  const body = raw.slice(1, -1);
  if (q === "'") return body.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  return body
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\');
}

// 把顶层内容按逗号切成条目（考虑嵌套括号与字符串）
function splitTopLevel(inner) {
  const parts = [];
  let depth = 0;
  let cur = '';
  let i = 0;
  while (i < inner.length) {
    const c = inner[i];
    if (c === "'" || c === '"') {
      const quote = c;
      cur += c;
      i++;
      while (i < inner.length) {
        const ch = inner[i];
        cur += ch;
        if (ch === '\\' && i + 1 < inner.length) {
          cur += inner[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (ch === quote) break;
      }
      continue;
    }
    if (c === '[' || c === '(' || c === '{') depth++;
    else if (c === ']' || c === ')' || c === '}') depth--;
    if (c === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

// 查找与 openIdx 处 '[' 匹配的 ']' 下标
function matchBracket(code, openIdx) {
  let depth = 0;
  let i = openIdx;
  while (i < code.length) {
    const c = code[i];
    if (c === "'" || c === '"') {
      const quote = c;
      i++;
      while (i < code.length) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === quote) break;
        i++;
      }
      i++;
      continue;
    }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function findTopLevelArrow(entry) {
  let depth = 0;
  let i = 0;
  while (i < entry.length) {
    const c = entry[i];
    if (c === "'" || c === '"') {
      const quote = c;
      i++;
      while (i < entry.length) {
        if (entry[i] === '\\') { i += 2; continue; }
        if (entry[i] === quote) break;
        i++;
      }
      i++;
      continue;
    }
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    if (depth === 0 && c === '=' && entry[i + 1] === '>') return i;
    i++;
  }
  return -1;
}

// 解析单个值表达式
function parseValue(expr, vars) {
  const t = expr.trim();
  if (t === '') return undefined;
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (/^-?\d+$/.test(t)) return Number(t);
  if (/^-?\d+\.\d+$/.test(t)) return Number(t);
  if (t[0] === "'" || t[0] === '"') {
    // 可能是字符串拼接 'a'.'b' 或函数调用的一部分
    if (t[t.length - 1] === t[0] && !/'\s*\.\s*'/.test(t)) return unquote(t);
    // 字符串拼接：拆开后逐段拼接
    if (/'[^']*'\s*\.\s*'/.test(t)) {
      return splitTopLevel(t.replace(/\s*\.\s*/g, ',')).map((x) => parseValue(x, vars)).join('');
    }
    return unquote(t);
  }
  if (t[0] === '[') {
    const end = matchBracket(t, 0);
    if (end === t.length - 1) return parseArray(t.slice(1, end), vars);
  }
  // 函数调用：env('KEY', default) / storage_path(...) / config(...)
  const fn = t.match(/^([A-Za-z_\\][\w\\]*)\((.*)\)$/s);
  if (fn) {
    const name = fn[1].split('\\').pop();
    const args = splitTopLevel(fn[2]).map((a) => parseValue(a, vars));
    if (name === 'env') {
      // 用默认值（第二参数）求值；无默认值时返回 null 表示未知
      return args.length > 1 ? args[1] : null;
    }
    if (name === 'storage_path' || name === 'base_path' || name === 'config' || name === 'env') {
      return { __call: name, args };
    }
    return { __call: name, args };
  }
  // 变量 $foo
  if (t[0] === '$') {
    const name = t.slice(1);
    return Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : { __var: name };
  }
  // 类名/常量等
  return t;
}

function parseArray(inner, vars) {
  const out = {};
  const arr = [];
  let isList = true;
  for (const part of splitTopLevel(inner)) {
    const entry = part.trim();
    if (!entry) continue;
    const arrow = findTopLevelArrow(entry);
    if (arrow === -1) {
      arr.push(parseValue(entry, vars));
      out[arr.length - 1] = arr[arr.length - 1];
      continue;
    }
    const rawKey = entry.slice(0, arrow).trim();
    const rawVal = entry.slice(arrow + 2);
    const key = rawKey[0] === "'" || rawKey[0] === '"' ? unquote(rawKey) : rawKey;
    const val = parseValue(rawVal, vars);
    out[key] = val;
    isList = false;
  }
  return out;
}

// 提取 $var = env('KEY', 'default'); 形式的默认值表
export function extractVars(code) {
  const vars = {};
  const re = /\$([A-Za-z_]\w*)\s*=\s*env\(\s*(['"])([^'"]+)\2\s*(?:,\s*([^)]+))?\)\s*;/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    let def = m[4] === undefined ? null : m[4].trim();
    if (typeof def === 'string') {
      if ((def[0] === "'" && def[def.length - 1] === "'") || (def[0] === '"' && def[def.length - 1] === '"')) {
        def = unquote(def);
      } else if (def === 'true') def = true;
      else if (def === 'false') def = false;
      else if (/^-?\d+$/.test(def)) def = Number(def);
    }
    vars[m[1]] = def;
  }
  return vars;
}

// 解析一个 PHP 配置文件：返回 { value: 数组对象, vars }
export function parsePhpConfig(src) {
  const code = stripPhpComments(src);
  const vars = extractVars(code);
  const m = code.match(/return\s*\[/);
  if (!m) return { value: null, vars, code };
  const open = code.indexOf('[', m.index);
  const end = matchBracket(code, open);
  if (end === -1) return { value: null, vars, code };
  return { value: parseArray(code.slice(open + 1, end), vars), vars, code };
}

// 解析 .env 风格文本为对象（值去引号；行内 # 注释截断）
export function parseDotenv(src) {
  const out = {};
  for (const rawLine of src.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    // 去掉未加引号值后的行内注释（如 DB_PASSWORD=  # 注释）
    if (v && v[0] !== '"' && v[0] !== "'") {
      const hash = v.indexOf(' #');
      if (hash >= 0) v = v.slice(0, hash).trim();
    }
    if ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'")) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

// 解析 supervisor ini 风格：返回 { sections: {name: {key: value}} }
export function parseIni(src) {
  const sections = {};
  let cur = null;
  for (const rawLine of src.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const sec = line.match(/^\[(.+)\]$/);
    if (sec) { cur = sec[1]; sections[cur] = {}; continue; }
    if (!cur) continue;
    const kv = line.match(/^([^=]+)=(.*)$/);
    if (kv) sections[cur][kv[1].trim()] = kv[2].trim();
  }
  return { sections };
}

// 解析 nginx 配置：返回非注释行数组（行内 # 后截断）
export function parseNginxLines(src) {
  const out = [];
  for (const rawLine of src.split(/\r?\n/)) {
    const hash = rawLine.indexOf('#');
    const line = (hash >= 0 ? rawLine.slice(0, hash) : rawLine).trim();
    if (line) out.push(line);
  }
  return out;
}

// 解析 deploy.sh：返回顶层命令序列（去注释/空行；处理行尾续行与 && 串联）
export function parseShellCommands(src) {
  const logical = [];
  let buf = '';
  for (const rawLine of src.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '');
    if (!buf && (line.trim() === '' || line.trim().startsWith('#'))) continue;
    if (line.endsWith('\\')) { buf += line.slice(0, -1) + ' '; continue; }
    logical.push((buf + line).trim());
    buf = '';
  }
  if (buf.trim()) logical.push(buf.trim());
  const cmds = [];
  for (const l of logical) {
    for (const piece of l.split('&&')) {
      const c = piece.trim();
      if (c) cmds.push(c);
    }
  }
  return cmds;
}

// ---------- 22278 追加：Laravel 路由 / rules() / const 数组 / 常量字符串解析 ----------

// 解析 Route::get('/orders', [OrderController::class, 'index']); 形式的路由定义
export function parseRoutes(src) {
  const code = stripPhpComments(src);
  const out = [];
  const re = /Route::(get|post|patch|put|delete)\(\s*['"]([^'"]+)['"]/gi;
  let m;
  while ((m = re.exec(code)) !== null) {
    out.push({ method: m[1].toUpperCase(), path: m[2] });
  }
  return out;
}

// 找到 marker 之后的第一个 return [...] 并解析为结构化值
export function parseReturnArrayIn(src, marker) {
  const code = stripPhpComments(src);
  const mi = code.indexOf(marker);
  if (mi < 0) return null;
  const ri = code.indexOf('return', mi);
  if (ri < 0) return null;
  const open = code.indexOf('[', ri);
  if (open < 0) return null;
  const end = matchBracket(code, open);
  if (end < 0) return null;
  const vars = extractVars(code);
  return parseArray(code.slice(open + 1, end), vars);
}

// 解析 public const NAME = [ ... ]; 形式的常量数组
export function parseConstArray(src, name) {
  const code = stripPhpComments(src);
  const re = new RegExp('const\\s+' + name + '\\s*=\\s*\\[');
  const m = code.match(re);
  if (!m) return null;
  const open = code.indexOf('[', m.index);
  const end = matchBracket(code, open);
  if (end < 0) return null;
  return parseArray(code.slice(open + 1, end), extractVars(code));
}

// 解析 public const NAME = 'value'; 形式的字符串常量表
export function parseConstStrings(src) {
  const code = stripPhpComments(src);
  const out = {};
  const re = /const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*'([^']*)'\s*;/g;
  let m;
  while ((m = re.exec(code)) !== null) out[m[1]] = m[2];
  return out;
}
