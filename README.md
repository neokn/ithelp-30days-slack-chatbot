# Slack Intelligent Bot

An intelligent chatbot that combines Firebase Genkit and Slack Bolt to provide AI-powered conversational experiences in Slack channels. The project is architected as a microservices solution with separate GenKit and Slack Bolt services.

## Project Overview

This project integrates:

- **Firebase Genkit Service** - For AI flow management and generative AI capabilities
- **Slack Bolt Service** - For Slack application development and message handling
- **Playwright MCP** - For browser automation capabilities
- **Docker** - For containerized deployment
- **Bun** - As runtime environment

## Architecture

The project is structured as a monorepo with microservices:

```
├── GenKit/          # GenKit AI service
├── SlackBolt/       # Slack Bolt service
├── docker-compose.yml
└── .env            # Shared environment variables
```

### Services

- **genkit-service**: Handles AI processing and flow management (Port 3400)
- **slack-service**: Manages Slack interactions and message routing
- **playwright-mcp**: Provides browser automation capabilities (Port 8931)

## Tech Stack

- **Runtime**: Bun
- **Language**: TypeScript
- **AI Framework**: Firebase Genkit
- **Slack SDK**: Slack Bolt
- **Containerization**: Docker & Docker Compose
- **License**: MIT

## Getting Started

### Prerequisites

- [Bun](https://bun.com) runtime
- [Docker](https://docker.com) and Docker Compose

### Installation

1. Clone and navigate to the project directory

2. Set up environment variables

    ```bash
    cp template.env .env
    # Edit .env with your actual tokens and API keys
    ```

3. Install dependencies for each service

    ```bash
    # Install GenKit service dependencies
    cd GenKit && bun install && cd ..

    # Install Slack service dependencies
    cd SlackBolt && bun install && cd ..

    # Install root dependencies
    bun install
    ```

### Configuration

#### Environment Variables

Required environment variables in `.env`:

- `SLACK_BOT_TOKEN` - Your Slack bot token (starts with `xoxb-`)
- `SLACK_APP_TOKEN` - Your Slack app token (starts with `xapp-`) for Socket Mode
- `SLACK_BOT_USER_ID` - Your Slack bot user ID
- `GEMINI_API_KEY` - Your Google Gemini API key
- `GENKIT_SERVICE_URL` - URL for GenKit service (default: http://genkit-service:3400)

#### Get Credentials

**Slack Tokens** from [Slack API App](https://api.slack.com/apps):
- SLACK_BOT_TOKEN
- SLACK_APP_TOKEN
- SLACK_BOT_USER_ID

**Gemini API Key** from [Google AI Studio](https://aistudio.google.com/):
- GEMINI_API_KEY

### Running the Application

#### Docker Compose (Recommended)

```bash
# Start all services
docker compose up -d

# View logs
docker compose logs -f

# Stop services
docker compose down
```

#### Development Mode

```bash
# Run all services in development mode
bun run dev

# Or run individual services:
cd GenKit && bun run dev    # GenKit service
cd SlackBolt && bun run dev # Slack service
```

#### Production Build

```bash
# Build all services
cd GenKit && bun run build && cd ..
cd SlackBolt && bun run build && cd ..

# Start built services
cd GenKit && bun run start & cd ..
cd SlackBolt && bun run start & cd ..
```

### Slack App Setup

Using App Manifest

The [`slack_app_manifest.json`](./slack_app_manifest.json) file contains all the basic necessary configuration for your Slack app

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Author

Neo Kusanagi - Copyright (c) 2025
