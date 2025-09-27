import { routeAgentRequest, type Schedule, callable } from "agents";
import { WorkflowEntrypoint, WorkflowStep, type WorkflowEvent } from 'cloudflare:workers';

import { getSchedulePrompt } from "agents/schedule";

import { AIChatAgent } from "agents/ai-chat-agent";
import {
  generateId,
  streamText,
  type StreamTextOnFinishCallback,
  stepCountIs,
  createUIMessageStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  type ToolSet
} from "ai";
import { processToolCalls, cleanupMessages } from "./utils";
import { tools, executions } from "./tools";
import { createWorkersAI } from "workers-ai-provider";

// Using Cloudflare Workers AI with Llama 3.3 70B Instruct

/**
 * Chat Agent implementation that handles real-time AI chat interactions
 */
class Chat extends AIChatAgent<Env, VoiceNotesState> {
  initialState: VoiceNotesState = {
    tasks: [],
    userProfile: { 
      name: '', 
      preferredCategories: ['maintenance', 'logistics', 'admin'] 
    }
  };

  /**
   * Handles incoming chat messages and manages the response stream
   */
  async onChatMessage(
    onFinish: StreamTextOnFinishCallback<ToolSet>,
    _options?: { abortSignal?: AbortSignal }
  ) {

    // Collect all tools, including MCP tools
    const allTools = {
      ...tools,
      ...this.mcp.getAITools()
    };

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        // Clean up incomplete tool calls to prevent API errors
        const cleanedMessages = cleanupMessages(this.messages);

        // Process any pending tool calls from previous messages
        // This handles human-in-the-loop confirmations for tools
        const processedMessages = await processToolCalls({
          messages: cleanedMessages,
          dataStream: writer,
          tools: allTools,
          executions
        });

        // Create Workers AI model - using Llama 3.3 70B fast variant
        const model = createWorkersAI({ binding: this.env.AI })("@cf/meta/llama-3.3-70b-instruct-fp8-fast" as any);

        // Simple approach: Auto-detect tasks and handle them
        const lastMessage = this.messages[this.messages.length - 1];
        const userText = lastMessage?.parts?.find(part => part.type === 'text')?.text || '';
        
        // Check if this looks like a task with deadline
        const deadlineMatch = userText.match(/\b(by|due|before|until)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|next\s+\w+|this\s+\w+|\d{1,2}\/\d{1,2}|\d{4}-\d{2}-\d{2})/i);
        
        if (userText && (userText.toLowerCase().includes('fix') || 
                        userText.toLowerCase().includes('repair') || 
                        userText.toLowerCase().includes('call') ||
                        userText.toLowerCase().includes('schedule') ||
                        deadlineMatch)) {
          
          const deadline = deadlineMatch ? deadlineMatch[2] : undefined;
          
          try {
            const task = await this.addTask(userText, deadline);
            const responseText = `Task extracted and saved!

**Task**: ${task.task}
**Location**: ${task.location || 'Not specified'}
**Deadline**: ${task.deadline || 'Not specified'}
**Urgency**: ${task.urgency}/5
**Category**: ${task.category}
**Status**: ${task.status}
${task.deadline ? '\n**Reminder workflow started!**' : ''}

Your task has been saved! You now have ${this.state.tasks.length} total tasks.`;

            // Add a simple text response message
            this.saveMessages([
              ...this.messages,
              {
                id: generateId(),
                role: "assistant",
                parts: [{ type: "text", text: responseText }],
                metadata: { createdAt: new Date() }
              }
            ]);
            return;
          } catch (error: any) {
            const errorText = `Error extracting task: ${error.message}`;
            this.saveMessages([
              ...this.messages,
              {
                id: generateId(),
                role: "assistant", 
                parts: [{ type: "text", text: errorText }],
                metadata: { createdAt: new Date() }
              }
            ]);
            return;
          }
        }

        // Fall back to normal AI chat for non-task messages
        const result = streamText({
          system: `You are a Voice Notes Agent. You help users manage tasks and provide information.

If users ask about their tasks or want general assistance, respond helpfully.

${getSchedulePrompt({ date: new Date() })}`,

          messages: convertToModelMessages(processedMessages),
          model,
          tools: allTools,
          // Type boundary: streamText expects specific tool types, but base class uses ToolSet
          // This is safe because our tools satisfy ToolSet interface (verified by 'satisfies' in tools.ts)
          onFinish: onFinish as unknown as StreamTextOnFinishCallback<
            typeof allTools
          >,
          stopWhen: stepCountIs(10)
        });

        writer.merge(result.toUIMessageStream());
      }
    });

    return createUIMessageStreamResponse({ stream });
  }
  async executeTask(description: string, _task: Schedule<string>) {
    await this.saveMessages([
      ...this.messages,
      {
        id: generateId(),
        role: "user",
        parts: [
          {
            type: "text",
            text: `Running scheduled task: ${description}`
          }
        ],
        metadata: {
          createdAt: new Date()
        }
      }
    ]);
  }

  @callable()
  async addTask(text: string, deadline?: string) {
    const task: Task = {
      id: crypto.randomUUID(),
      task: text.slice(0, 100),
      location: null,
      deadline: deadline || null,
      urgency: 3,
      category: 'other',
      status: 'pending',
      createdAt: new Date().toISOString(),
      transcription: text
    };

    this.setState({
      ...this.state,
      tasks: [...this.state.tasks, task]
    });

    // If task has a deadline, start a reminder workflow
    if (task.deadline) {
      console.log(`Attempting to start workflow for: ${task.task} (due: ${task.deadline})`);
      try {
        if (this.env.TASK_REMINDER) {
          // Production: Real workflow
          console.log(`TASK_REMINDER binding exists, creating workflow...`);
          const workflowInstance = await this.env.TASK_REMINDER.create({
            params: {
              taskId: task.id,
              taskText: task.task,
              deadline: task.deadline
            }
          });
          console.log(`Workflow created successfully:`, workflowInstance.id);
        } else {
          // Local development: Simulate workflow
          console.log(`LOCAL: Would start reminder workflow for: ${task.task} (due: ${task.deadline})`);
          console.log(`LOCAL: In production, you'd get reminded 24h before ${task.deadline}`);
        }
      } catch (error: any) {
        console.error('Error starting workflow:', error);
        console.error('Error details:', error.message, error.stack);
      }
    } else {
      console.log(`No deadline provided for task: ${task.task}`);
    }

    return task;
  }

  @callable()
  async getTasks() {
    return this.state.tasks;
  }

  @callable()
  async getTasksCount() {
    return this.state.tasks.length;
  }
}

/**
 * Task data structure for voice notes
 */
interface Task {
  id: string;
  task: string;
  location?: string | null;
  deadline?: string | null;
  urgency: number;
  category: string;
  status: string;
  createdAt: string;
  transcription?: string;
}

/**
 * State structure for the Voice Notes Agent
 */
interface VoiceNotesState {
  tasks: Task[];
  userProfile: {
    name: string;
    preferredCategories: string[];
  };
}

/**
 * Simple Workflow for task reminders
 */
export class TaskReminderWorkflow extends WorkflowEntrypoint {
  async run(event: WorkflowEvent<{taskId: string, taskText: string, deadline: string}>, step: WorkflowStep) {
    const { taskText, deadline } = event.payload;
    
    console.log(`WORKFLOW STARTED: Task "${taskText}", deadline: "${deadline}"`);
    
    // Better deadline parsing
    let deadlineDate = new Date();
    const today = new Date();
    
    if (deadline.toLowerCase() === 'tomorrow') {
      deadlineDate.setDate(today.getDate() + 1);
    } else if (deadline.toLowerCase() === 'today') {
      deadlineDate = today;
    } else if (['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].includes(deadline.toLowerCase())) {
      // Find next occurrence of this day
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const targetDay = days.indexOf(deadline.toLowerCase());
      const currentDay = today.getDay();
      let daysAhead = targetDay - currentDay;
      if (daysAhead <= 0) daysAhead += 7; // Next week if day has passed
      deadlineDate.setDate(today.getDate() + daysAhead);
    } else {
      deadlineDate = new Date(deadline);
    }
    
    const reminderTime = new Date(deadlineDate.getTime() - (24 * 60 * 60 * 1000)); // 24h before
    const now = new Date();
    
    console.log(`Deadline: ${deadlineDate.toISOString()}`);
    console.log(`Reminder time: ${reminderTime.toISOString()}`);
    console.log(`Current time: ${now.toISOString()}`);
    
    // If reminder time is in the past, remind immediately
    if (reminderTime <= now) {
      await step.do('send-immediate-reminder', async () => {
        console.log(`IMMEDIATE REMINDER: Task "${taskText}" is due ${deadline}`);
        
        // Send webhook notification
        if (process.env.REMINDER_WEBHOOK_URL) {
          try {
            await fetch(process.env.REMINDER_WEBHOOK_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'immediate_reminder',
                task: taskText,
                deadline: deadline,
                message: `IMMEDIATE REMINDER: Task "${taskText}" is due ${deadline}`,
                timestamp: new Date().toISOString()
              })
            });
            console.log(`Webhook sent for immediate reminder`);
          } catch (error) {
            console.error(`Webhook failed:`, error);
          }
        }
        
        return `Immediate reminder sent for task: ${taskText}`;
      });
      console.log(`WORKFLOW COMPLETED: Immediate reminder sent`);
    } else {
      // Wait until reminder time - use exact milliseconds
      const waitTimeMs = reminderTime.getTime() - now.getTime();
      const waitTimeSeconds = Math.max(60, Math.floor(waitTimeMs / 1000)); // At least 1 minute
      
      console.log(`SLEEPING: Will wait ${waitTimeSeconds} seconds before reminder`);
      await step.sleep('wait-for-reminder-time', waitTimeSeconds);
      
      // Send the reminder
      await step.do('send-reminder', async () => {
        console.log(`REMINDER: Task "${taskText}" is due tomorrow (${deadline})`);
        
        // Send webhook notification  
        if (process.env.REMINDER_WEBHOOK_URL) {
          try {
            await fetch(process.env.REMINDER_WEBHOOK_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'scheduled_reminder',
                task: taskText,
                deadline: deadline,
                message: `REMINDER: Task "${taskText}" is due tomorrow (${deadline})`,
                timestamp: new Date().toISOString()
              })
            });
            console.log(`Webhook sent for scheduled reminder`);
          } catch (error) {
            console.error(`Webhook failed:`, error);
          }
        }
        
        return `Reminder sent for task: ${taskText}`;
      });
      console.log(`WORKFLOW COMPLETED: Scheduled reminder sent`);
    }
  }
}

/**
 * Worker entry point that routes incoming requests to the appropriate handler
 */
// Export the classes for Durable Objects
export { Chat };

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/check-ai-status") {
      const hasAI = !!env.AI;
      return Response.json({
        success: hasAI,
        model: "llama-3.3-70b-instruct"
      });
    }

    console.log(`Request: ${request.method} ${url.pathname}`);
    
    try {
      const agentResponse = await routeAgentRequest(request, env);
      if (agentResponse) {
        console.log(`Agent response: ${agentResponse.status}`);
        return agentResponse;
      }
    } catch (error:any ) {
      console.error(`Agent routing error:`, error);
      return new Response(`Agent Error: ${error.message}`, { status: 500 });
    }
    
    return new Response("Not found", { status: 404 });
  }
} satisfies ExportedHandler<Env>;
