import { readFileSync } from 'node:fs';
import { ruleCoach } from '../src/coach.mjs';
// Local protocol demonstration; replace this executable with an independent agent bridge.
const request=JSON.parse(readFileSync(0,'utf8'));
const plan=await ruleCoach('balanced')(request.view);
process.stdout.write(JSON.stringify(plan));
