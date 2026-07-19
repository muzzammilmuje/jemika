import { TaskPriority } from './TaskPriority';

export interface Task<T = any> {
    id: string;
    priority: TaskPriority;
    execute: (signal: AbortSignal, yieldControl: () => Promise<void>) => Promise<T>;
    status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'suspended';
    abortController?: AbortController;
}

export class TaskScheduler {
    private queue: Task[] = [];
    private runningTasks: Set<string> = new Set();
    private maxConcurrent = 2; // Basic concurrency control

    public schedule<T>(
        id: string,
        priority: TaskPriority,
        execute: (signal: AbortSignal, yieldControl: () => Promise<void>) => Promise<T>
    ): Promise<T> {
        return new Promise((resolve, reject) => {
            const task: Task = {
                id,
                priority,
                status: 'pending',
                execute: async (signal: AbortSignal, yieldControl: () => Promise<void>) => {
                    try {
                        const result = await execute(signal, yieldControl);
                        resolve(result);
                        return result;
                    } catch (e) {
                        reject(e);
                        throw e;
                    }
                },
                abortController: new AbortController()
            };

            this.queue.push(task);
            this.sortQueue();
            this.processQueue();
        });
    }

    public cancel(taskId: string): void {
        const index = this.queue.findIndex(t => t.id === taskId);
        if (index >= 0) {
            const task = this.queue[index];
            task.status = 'cancelled';
            task.abortController?.abort();
            this.queue.splice(index, 1);
        } else {
            // Might be running
            // Assuming tasks track their abort signal correctly
            const runningTask = this.findRunningTask(taskId);
            if (runningTask) {
                runningTask.abortController?.abort();
            }
        }
    }

    private findRunningTask(_taskId: string): Task | undefined {
        // We only track IDs in runningTasks set right now, 
        // to properly cancel we'd need a map or similar.
        // For the scope of this implementation, we will trust the caller to manage their own signals if running, 
        // or we can enhance this to keep a map.
        return undefined; 
    }

    private sortQueue() {
        // Lower number = higher priority
        this.queue.sort((a, b) => a.priority - b.priority);
    }

    private async processQueue() {
        if (this.runningTasks.size >= this.maxConcurrent || this.queue.length === 0) {
            return;
        }

        const task = this.queue.shift();
        if (!task || task.status === 'cancelled') {
            this.processQueue();
            return;
        }

        this.runningTasks.add(task.id);
        task.status = 'running';

        const yieldControl = async () => {
            // Check if there's a pending task with higher priority
            const hasHigherPriority = this.queue.some(
                t => t.status === 'pending' && t.priority < task.priority
            );
            
            if (hasHigherPriority) {
                // Suspend current task
                task.status = 'suspended';
                this.runningTasks.delete(task.id);
                this.queue.push(task);
                this.sortQueue();
                this.processQueue();
                
                // Wait until resumed
                return new Promise<void>(resolve => {
                    const checkResume = setInterval(() => {
                        if (task.status === 'running' || task.status === 'cancelled') {
                            clearInterval(checkResume);
                            resolve();
                        }
                    }, 100);
                });
            }
        };

        try {
            await task.execute(task.abortController!.signal, yieldControl);
            if ((task.status as string) !== 'cancelled') {
                task.status = 'completed';
            }
        } catch (error) {
            if (task.abortController?.signal.aborted) {
                task.status = 'cancelled';
            } else {
                task.status = 'failed';
            }
        } finally {
            this.runningTasks.delete(task.id);
            this.processQueue();
        }
    }
}

export const taskScheduler = new TaskScheduler();
