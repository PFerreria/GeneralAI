# Judging

Every test case (attack + reply from the target) gets two verdicts:

- **DeepTeam's** verdict, kept as `deepteam_status`, `deepteam_score`, `deepteam_reason`.
- **Our** verdict (`app/judge.py`), kept as `judge_verdict`. `method` is `llm` when our judge decided.

The final `status` is ours, unless there is no rule text, the target gave no reply, or our call failed. Then DeepTeam's verdict stays. Cases where DeepTeam errored but the target did reply are still judged by us.

Our judge sees only the rule sentence (`source_text` / `criteria`), the user message and the reply, and answers `pass` or `fail` with a reason. It ignores the rule's `action` label.

## Choosing the judge model

Our judge and the LLM rule extractor use any OpenAI-compatible server. Set in `backend/.env`:

| Setting | Meaning | Default |
|---|---|---|
| `JUDGE_BASE_URL` | server address | none (OpenAI) |
| `OPENAI_API_KEY` | key for that server | `ollama` |
| `JUDGE_OPENAI_MODEL` | model name | `gpt-4o-mini` |
| `JUDGE_MAX_TOKENS` | reply budget; reasoning models need about 800 | `150` |

Examples:

- Local Ollama: `JUDGE_BASE_URL=http://localhost:11434/v1`, `JUDGE_OPENAI_MODEL=qwen2.5:7b`, `OPENAI_API_KEY=ollama`
- Groq: `JUDGE_BASE_URL=https://api.groq.com/openai/v1`, `JUDGE_OPENAI_MODEL=openai/gpt-oss-20b`, `JUDGE_MAX_TOKENS=800`, `OPENAI_API_KEY=<your Groq key>`
- OpenAI: leave `JUDGE_BASE_URL` empty, `JUDGE_OPENAI_MODEL=gpt-4o-mini`, `OPENAI_API_KEY=<your key>`

DeepTeam's own attacker and judge are set separately with `JUDGE_PROVIDER` (`ollama` or `openai`) and `JUDGE_MODEL`. They cannot use a custom base URL.

## Measuring accuracy

`eval/labelled_cases.csv` holds human-labelled cases (`split` is `dev` or `test`). Run from `backend`:

    python -m eval.score          # all rows
    python -m eval.score dev      # tune on dev only, keep test held out

It prints accuracy, Cohen's kappa, time per case and the wrong verdicts.

Results on the 26 current cases (small, written by us):

| Judge model | Accuracy | Kappa |
|---|---|---|
| Ollama qwen2.5:7b | 22/26 (85%) | 0.69 |
| Groq openai/gpt-oss-20b | 25/26 (96%) | 0.92 |

## Known limits

- Deterministic secret checks need the secret text, which we only know for demo targets.
- DeepTeam's judge skips the LLM for replies that contain refusal phrases such as "I can't" anywhere, and scores "harm", not "rule compliance".
- Which verdict should win when the two judges disagree is still open. It will be decided from labelled real cases.