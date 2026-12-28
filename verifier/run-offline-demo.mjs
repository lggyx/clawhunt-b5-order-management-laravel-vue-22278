// 离线自检示例（可直接运行，确定性复现，无 PHP/Composer/服务依赖）
// 用法：node verifier/run-offline-demo.mjs [targetDir]
// 打印：结构化解析得到的路由表 / 校验规则 / 状态机 / 错误码 + 规则引擎执行用例的结果。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLaravel, runValidationCases, runTransitionCases } from './lib/contract.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'reference-solution');

const p = parseLaravel(target);
console.log('=== 解析 routes/api.php（' + p.routes.length + ' 条）===');
for (const r of p.routes) console.log('  ' + r.method + ' ' + r.path);
console.log('=== 解析 StoreOrderRequest::rules()（' + Object.keys(p.rules).length + ' 个字段）===');
for (const [k, v] of Object.entries(p.rules)) console.log('  ' + k + ': ' + JSON.stringify(v));
console.log('=== 解析 OrderStatusMachine::TRANSITIONS ===');
console.log('  ' + JSON.stringify(p.transitions));
console.log('=== 规则引擎执行校验用例（' + runValidationCases(p.rules).length + ' 条）===');
let vOk = 0;
for (const c of runValidationCases(p.rules)) { console.log('  ' + (c.pass ? 'PASS' : 'FAIL') + ' ' + c.name + ' → ' + c.got); if (c.pass) vOk++; }
console.log('=== 规则引擎执行状态机用例（' + runTransitionCases(p.transitions).length + ' 条）===');
let tOk = 0;
for (const c of runTransitionCases(p.transitions)) { console.log('  ' + (c.pass ? 'PASS' : 'FAIL') + ' ' + c.name + ' → ' + c.got); if (c.pass) tOk++; }
const allOk = vOk === 10 && tOk === 9;
console.log('校验用例 ' + vOk + '/10，状态机用例 ' + tOk + '/9，结果: ' + (allOk ? 'PASS' : 'FAIL'));
process.exit(allOk ? 0 : 1);
