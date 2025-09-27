/**
 * Tool definitions for the AI chat agent
 * Tools can either require human confirmation or execute automatically
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod/v3";
import type { Chat } from "./server";
import { getCurrentAgent } from "agents";
import { scheduleSchema } from "agents/schedule";

// Removed unnecessary weather and local time tools

const scheduleTask = tool({
  description: "A tool to schedule a task to be executed at a later time",
  inputSchema: scheduleSchema,
  execute: async ({ when, description }) => {
    // we can now read the agent context from the ALS store
    const { agent } = getCurrentAgent<Chat>();

    function throwError(msg: string): string {
      throw new Error(msg);
    }
    if (when.type === "no-schedule") {
      return "Not a valid schedule input";
    }
    const input =
      when.type === "scheduled"
        ? when.date // scheduled
        : when.type === "delayed"
          ? when.delayInSeconds // delayed
          : when.type === "cron"
            ? when.cron // cron
            : throwError("not a valid schedule input");
    try {
      agent!.schedule(input!, "executeTask", description);
    } catch (error) {
      console.error("error scheduling task", error);
      return `Error scheduling task: ${error}`;
    }
    return `Task scheduled for type "${when.type}" : ${input}`;
  }
});

/**
 * Tool to list all scheduled tasks
 * This executes automatically without requiring human confirmation
 */
const getScheduledTasks = tool({
  description: "List all tasks that have been scheduled",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();

    try {
      const tasks = agent!.getSchedules();
      if (!tasks || tasks.length === 0) {
        return "No scheduled tasks found.";
      }
      return tasks;
    } catch (error) {
      console.error("Error listing scheduled tasks", error);
      return `Error listing scheduled tasks: ${error}`;
    }
  }
});

/**
 * Tool to cancel a scheduled task by its ID
 * This executes automatically without requiring human confirmation
 */
const cancelScheduledTask = tool({
  description: "Cancel a scheduled task using its ID",
  inputSchema: z.object({
    taskId: z.string().describe("The ID of the task to cancel")
  }),
  execute: async ({ taskId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      await agent!.cancelSchedule(taskId);
      return `Task ${taskId} has been successfully canceled.`;
    } catch (error) {
      console.error("Error canceling scheduled task", error);
      return `Error canceling task ${taskId}: ${error}`;
    }
  }
});

/**
 * Export all available tools
 * These will be provided to the AI model to describe available capabilities
 */
/**
 * Tool to add a voice note task
 */
const addTask = tool({
  description: "Extract and save a task from user text, including deadlines for workflow reminders",
  inputSchema: z.object({
    text: z.string().describe("The text to extract task information from"),
    deadline: z.string().optional().describe("When the task is due (e.g., 'Friday', 'tomorrow', '2025-01-15')")
  }),
  execute: async ({ text, deadline }) => {
    const { agent } = getCurrentAgent<Chat>();
    if (!agent) throw new Error("Agent not found");
    
    // Create task text with deadline info
    const taskText = deadline ? `${text} (due: ${deadline})` : text;
    
    // Use agent's addTask method (which handles workflows) - pass deadline directly
    const task = await agent.addTask(taskText, deadline);

    const reminderNote = deadline ? "\n**Reminder workflow started!**" : "";
    
    return `Task extracted and saved!
    
**Task**: ${task.task}
**Location**: ${task.location || 'Not specified'}  
**Deadline**: ${deadline || 'Not specified'}
**Urgency**: ${task.urgency}/5
**Category**: ${task.category}
**Status**: ${task.status}${reminderNote}

Your task has been saved! You now have ${agent.state.tasks.length} total tasks.`;
  }
});

/**
 * Tool to get all tasks
 */
const getTasks = tool({
  description: "Get all saved tasks",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();
    if (!agent) throw new Error("Agent not found");
    const tasks = await agent.getTasks();
    if (tasks.length === 0) {
      return "No tasks found. Add some tasks first!";
    }
    return `Your ${tasks.length} tasks:\n\n` + 
      tasks.map((task, i) => 
        `${i+1}. **${task.task}** (${task.category}, urgency: ${task.urgency}/5)`
      ).join('\n');
  }
});

export const tools = {
  scheduleTask,
  getScheduledTasks,
  cancelScheduledTask,
  addTask,
  getTasks
} satisfies ToolSet;

/**
 * Implementation of confirmation-required tools
 * This object contains the actual logic for tools that need human approval
 */
export const executions = {
  // No confirmation-required tools currently
};
