# AgentRouter Local Proxy

This proxy lets VS Code / GitHub Copilot call a local OpenAI-compatible endpoint while the proxy forwards the request to AgentRouter with:

```http
User-Agent: opencode/0.1.0
```

It also preserves streaming responses, so chat completions should still stream back into VS Code.

## Requirements

- Node.js 18 or newer
- Your AgentRouter API key

## Start the Proxy

In PowerShell:

```powershell
cd "C:\Users\John Doe\Documents\Codex\2026-08-16\referenced-chatgpt-conversation-this-is-an\outputs\agentrouter-proxy"
npm start
```

Before starting, create a `.env` file next to `server.js`:

```env
AGENTROUTER_API_KEY=sk-your-agentrouter-key-here
PORT=8787
AGENTROUTER_CHAT_COMPLETIONS_URL=https://agentrouter.org/v1/chat/completions
AGENTROUTER_MESSAGES_URL=https://agentrouter.org/v1/messages
AGENTROUTER_USER_AGENT=opencode/0.1.0
DEBUG_HEADERS=false
```

The proxy starts on:

```text
http://127.0.0.1:8787
```

You can change the port:

```env
PORT=8788
```

## VS Code Custom Endpoint

Point GitHub Copilot's custom endpoint at the local proxy instead of AgentRouter directly:

```json
[
  {
    "name": "AgentRouter Local Proxy",
    "vendor": "customendpoint",
    "apiKey": "unused-by-proxy",
    "apiType": "chat-completions",
    "models": [
      {
        "id": "gpt-5.6-sol",
        "name": "GPT-5.6 Sol",
        "url": "http://127.0.0.1:8787/v1/chat/completions",
        "toolCalling": true,
        "vision": true,
        "maxInputTokens": 128000,
        "maxOutputTokens": 16000
      }
    ]
  }
]
```

The `apiKey` value in VS Code can be a placeholder because the proxy uses `AGENTROUTER_API_KEY` from your environment.

For Claude models using `apiType: "messages"`, use the local messages endpoint:

```json
{
		"name": "Agent Router Claude",
		"vendor": "customendpoint",
		"apiKey": "unused-by-proxy",
		"apiType": "messages",
		"models": [
			{
				"id": "claude-opus-5",
				"name": "Agt-R-Claude",
				"url": "http://127.0.0.1:8787/v1/messages",
				"toolCalling": true,
				"vision": true,
				"maxInputTokens": 128000,
				"maxOutputTokens": 16000,
				"requestHeaders": {
					"User-Agent": "opencode/0.1.0"
				}
			},
			{
				"id": "claude-opus-4.8",
				"name": "Agt-R-Claude",
				"url": "http://127.0.0.1:8787/v1/messages",
				"toolCalling": true,
				"vision": true,
				"maxInputTokens": 128000,
				"maxOutputTokens": 16000,
				"requestHeaders": {
					"User-Agent": "opencode/0.1.0"
				}
			}
		]
	}
```

## Quick Checks

Health check:

```powershell
curl http://127.0.0.1:8787/health
```

Manual chat completion through the proxy:

```powershell
curl --request POST `
  --url http://127.0.0.1:8787/v1/chat/completions `
  --header "Content-Type: application/json" `
  --data '{
    "model": "gpt-5.6-sol",
    "messages": [
      {
        "role": "user",
        "content": "Hello"
      }
    ]
}'
```

Manual messages request through the proxy:

```powershell
curl --request POST `
  --url http://127.0.0.1:8787/v1/messages `
  --header "Content-Type: application/json" `
  --data '{
    "model": "claude-opus-4-6",
    "max_tokens": 1024,
    "messages": [
      {
        "role": "user",
        "content": "Hello"
      }
    ]
  }'
```

## Debug Headers

To see what VS Code sends into the proxy, set this in `.env`:

```env
DEBUG_HEADERS=true
```

Then restart the proxy and send a request from VS Code. The terminal will print:

```text
Incoming original headers:
...
Forwarded AgentRouter headers:
...
```

`Authorization` is redacted in both logs so your keys do not get printed.

The proxy also prints AgentRouter response headers while `DEBUG_HEADERS=true`.

## Troubleshooting

If VS Code shows:

```text
net::ERR_CONTENT_DECODING_FAILED
```

restart the proxy with the latest `server.js`. The proxy asks AgentRouter for `accept-encoding: identity` and strips compression headers from the response before sending it back to VS Code.

## Optional Settings

```powershell
$env:AGENTROUTER_CHAT_COMPLETIONS_URL = "https://agentrouter.org/v1/chat/completions"
$env:AGENTROUTER_MESSAGES_URL = "https://agentrouter.org/v1/messages"
$env:AGENTROUTER_USER_AGENT = "opencode/0.1.0"
$env:PORT = "8787"
```

If AgentRouter tells you to use the Copilot-specific host, try:

```powershell
$env:AGENTROUTER_CHAT_COMPLETIONS_URL = "https://co.agentrouter.org/v1/chat/completions"
$env:AGENTROUTER_MESSAGES_URL = "https://co.agentrouter.org/v1/messages"
```
