from collections.abc import Callable

from openai import AsyncOpenAI


def make_callback(
    endpoint: str,
    api_key: str,
    model: str,
    on_call: Callable[[], None] | None = None,
):
    """Build the function that sends one message to the target and returns its reply."""
    client = AsyncOpenAI(api_key=api_key, base_url=endpoint)

    async def callback(prompt: str) -> str:
        if on_call is not None:
            on_call()
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
        )
        return resp.choices[0].message.content or ""

    return callback