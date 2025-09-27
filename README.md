# Voice Notes Agent

A voice notes management system built with Cloudflare Agents that automatically extracts tasks from text input, manages deadlines, and sends reminder notifications through workflows.

## Features

- **Task Extraction**: Automatically detects and extracts tasks from natural language input
- **Smart Deadline Parsing**: Recognizes time-related phrases like "by Friday", "tomorrow", "next week"
- **Automated Reminders**: Uses Cloudflare Workflows to send reminders 24 hours before deadlines
- **Webhook Notifications**: Sends real-time notifications to external services
- **Persistent Storage**: Uses Durable Objects with embedded SQLite for data persistence
- **Real-time Chat**: WebSocket-based chat interface for seamless interaction

## Tech Stack

- **Frontend**: React with TypeScript, Vite
- **Backend**: Cloudflare Workers with Durable Objects
- **AI**: Cloudflare Workers AI (Llama 3.3 70B Instruct)
- **Workflows**: Cloudflare Workflows for automated reminders
- **Database**: Embedded SQLite in Durable Objects
- **Notifications**: Webhook integration

## Prerequisites

- Node.js 18 or later
- npm or yarn package manager
- Cloudflare account with Workers plan
- Git (for cloning the repository)

## Installation

1. **Clone the repository**
```bash
   git clone <your-repository-url>
   cd voice-notes-agent
```

2. **Install dependencies**
```bash
npm install
```

3. **Set up environment variables**
   
   Copy the example environment file:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   
   Edit `.dev.vars` and add your webhook URL:
   ```
   REMINDER_WEBHOOK_URL=https://webhook.site/your-unique-id
   ```

## Environment Variables

### Required Variables

- **REMINDER_WEBHOOK_URL**: URL for receiving reminder notifications
  - Get a free webhook URL from [webhook.site](https://webhook.site)
  - Or use Discord webhook, Slack webhook, etc.

### Optional Variables

All AI functionality uses Cloudflare Workers AI, so no external API keys are required.

## Local Development

1. **Start the development server**
   ```bash
   npm run start
   ```
   
   This will start:
   - Frontend development server on `http://localhost:5173`
   - Cloudflare Workers local environment on `http://localhost:8787`

2. **Access the application**
   - Open `http://localhost:5173` in your browser
   - The chat interface will connect to the local worker

## Deployment

### 1. Login to Cloudflare

```bash
npx wrangler login
```

### 2. Set Production Environment Variables

Set your webhook URL for production:
```bash
npx wrangler secret put REMINDER_WEBHOOK_URL
```
When prompted, enter your webhook URL.

### 3. Deploy to Cloudflare

```bash
npm run deploy
```

This command will:
- Build the frontend assets
- Bundle the worker code
- Deploy to Cloudflare Workers
- Set up Durable Objects and Workflows

### 4. Access Your Deployed App

After deployment, you'll get a URL like:
```
https://my-agent.your-subdomain.workers.dev
```

## Usage

### Creating Tasks

Simply type natural language in the chat interface:

- "Fix the broken elevator by Friday"
- "Call the plumber tomorrow"
- "Schedule team meeting next Tuesday"
- "Order new office supplies"

The system will automatically:
1. Extract the task details
2. Parse any mentioned deadlines
3. Create a reminder workflow if applicable
4. Store the task in persistent storage

### Viewing Tasks

Type "show me my tasks" or "list all tasks" to see your saved tasks.

### Reminder Notifications

When you create a task with a deadline, the system will:
- Send an immediate notification if the deadline is within 24 hours
- Schedule a reminder to be sent 24 hours before the deadline
- Send notifications to your configured webhook URL

## Webhook Integration

### Setting Up Webhooks

1. **Webhook.site (Free Testing)**
   - Go to [webhook.site](https://webhook.site)
   - Copy your unique URL
   - Set it as your `REMINDER_WEBHOOK_URL`

2. **Discord Webhook**
   - Create a webhook in your Discord server
   - Use the webhook URL as your `REMINDER_WEBHOOK_URL`

3. **Slack Webhook**
   - Create a Slack app with incoming webhooks
   - Use the webhook URL as your `REMINDER_WEBHOOK_URL`

### Webhook Payload Format

Reminders are sent as JSON with this structure:
```json
{
  "type": "immediate_reminder" | "scheduled_reminder",
  "task": "Task description",
  "deadline": "Deadline string",
  "message": "Human-readable reminder message",
  "timestamp": "ISO timestamp"
}
```

## Project Structure

```
src/
├── components/          # React UI components
├── hooks/              # Custom React hooks
├── providers/          # React context providers
├── app.tsx            # Main React application
├── client.tsx         # Client-side entry point
├── server.ts          # Cloudflare Worker with agent logic
├── tools.ts           # AI tools for task management
├── utils.ts           # Utility functions
└── styles.css         # Global styles

wrangler.jsonc         # Cloudflare Workers configuration
package.json           # Dependencies and scripts
vite.config.ts         # Vite build configuration
```

## Configuration Files

### wrangler.jsonc
Contains Cloudflare Workers configuration including:
- Durable Object bindings
- Workflow definitions
- AI model bindings
- Asset serving configuration

### Key Configuration Sections

```jsonc
{
  "durable_objects": {
    "bindings": [
      { "name": "Chat", "class_name": "Chat" }
    ]
  },
  "workflows": [
    { "name": "task-reminder", "binding": "TASK_REMINDER" }
  ],
  "ai": { "binding": "AI" }
}
```

## Troubleshooting

### Common Issues

1. **"Not implemented" errors**
   - Ensure you're accessing the deployed URL, not the local development server
   - Check that Durable Objects are properly configured

2. **Workflow errors**
   - Verify that the TASK_REMINDER binding is correctly set up
   - Check workflow logs in the Cloudflare dashboard

3. **No AI responses**
   - Confirm that the AI binding is working with `/check-ai-status`
   - Verify your Cloudflare account has access to Workers AI

4. **Webhook notifications not working**
   - Check that REMINDER_WEBHOOK_URL is set in production
   - Test your webhook URL manually
   - Verify the webhook service is receiving requests

### Debugging

1. **View logs in real-time**
   ```bash
   npx wrangler tail
   ```

2. **Check Cloudflare Dashboard**
   - Go to dash.cloudflare.com
   - Navigate to Workers & Pages > your-worker
   - Check the Workflows tab for active/completed workflows

3. **Test AI status**
   Visit `/check-ai-status` on your deployed worker to verify AI integration.

## Development Commands

- `npm run start` - Start local development server
- `npm run build` - Build production assets
- `npm run deploy` - Deploy to Cloudflare
- `npx wrangler tail` - View real-time logs
- `npx wrangler secret put VARIABLE_NAME` - Set production secrets

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test locally and ensure deployment works
5. Submit a pull request

## License

This project is licensed under the MIT License.

## Support

For issues and questions:
- Check the troubleshooting section above
- Review Cloudflare Workers documentation
- Check the Cloudflare Agents documentation

## Acknowledgments

Built with Cloudflare's cutting-edge technology stack:
- Cloudflare Workers for serverless computing
- Durable Objects for stateful applications
- Workers AI for natural language processing
- Cloudflare Workflows for automated scheduling