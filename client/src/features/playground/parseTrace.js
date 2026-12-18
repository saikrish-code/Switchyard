// The evaluator's trace is a list of sentences (SPEC section 5). This turns each into a step the
// ExplainTrace view can draw: a check, a cross, a plain note, or the rollout bucket. The sentences are
// matched by their fixed wording in server/src/evaluator/evaluate.js. A line that matches nothing is
// kept as a plain note, so a new or reworded line still shows: it only loses its icon, never disappears.

const RULE = String.raw`(Rule \d+(?: \(.*?\))?)`;

const CLAUSE = new RegExp(`^${RULE}, clause (\\d+): (.*)\\.$`);
const RULE_NO_MATCH = new RegExp(`^${RULE} does not match\\.$`);
const RULE_MATCH = new RegExp(`^${RULE} matches: all (\\d+) clause\\(s\\) matched\\.$`);
const ROLLOUT =
  /^Rollout: targetingKey (.*) is in bucket (\d+) of (\d+), which belongs to variation (.*) \(buckets (\d+) to (\d+)\)\.$/;
const RESULT = /^Result: variation .* \(.*\)\.$/;

const step = (kind, text, extra = {}) => ({ kind, text, ...extra });

// A clause line ends in what happened: "...: matches", "...: does not match", or, when the attribute
// is missing or has the wrong type, "..., so the clause does not match".
function clauseKind(explanation) {
  if (explanation.endsWith(': matches')) return 'pass';
  if (explanation.endsWith('does not match')) return 'fail';
  return 'note';
}

/**
 * @param {string[]} trace the lines from the API
 * @returns {{ kind: 'pass' | 'fail' | 'note' | 'rollout', text: string, depth: number, rule?: string, rollout?: object }[]}
 *   `depth` 1 is a clause under the rule above it. The final "Result:" line is left out: the result row shows it.
 */
export function parseTrace(trace) {
  const steps = [];
  for (const line of trace) {
    if (RESULT.test(line)) continue;

    let match = line.match(CLAUSE);
    if (match) {
      const [, rule, position, explanation] = match;
      steps.push(
        step(clauseKind(explanation), `Clause ${position}: ${explanation}`, { depth: 1, rule }),
      );
      continue;
    }
    if ((match = line.match(RULE_MATCH))) {
      steps.push(
        step('pass', `${match[1]} matches: all ${match[2]} clause(s) matched`, { depth: 0 }),
      );
      continue;
    }
    if ((match = line.match(RULE_NO_MATCH))) {
      steps.push(step('fail', `${match[1]} does not match`, { depth: 0 }));
      continue;
    }
    if ((match = line.match(ROLLOUT))) {
      const [, , bucket, total, variation, start, end] = match;
      steps.push(
        step('rollout', line.replace(/\.$/, ''), {
          depth: 0,
          rollout: {
            bucket: Number(bucket),
            total: Number(total),
            variation,
            start: Number(start),
            // The sentence names the last bucket (inclusive); the bar and the checks use the first bucket after it.
            end: Number(end) + 1,
          },
        }),
      );
      continue;
    }

    const text = line.replace(/\.$/, '');
    let kind = 'note';
    if (line === 'The flag is enabled.') kind = 'pass';
    else if (/^The flag is (archived|disabled)/.test(line)) kind = 'fail';
    else if (/is an individual target for variation/.test(line)) kind = 'pass';
    else if (/is not in any individual target/.test(line)) kind = 'fail';
    else if (line === 'The flag does not exist.') kind = 'fail';
    else if (/^Invalid configuration:/.test(line)) kind = 'fail';
    else if (/has no targetingKey, so it serves the off variation/.test(line)) kind = 'fail';
    steps.push(step(kind, text, { depth: 0 }));
  }
  return steps;
}
