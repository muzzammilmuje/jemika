export interface AIHttpRequestOptions {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    headers?: Record<string, string>;
    body?: any;
    timeout?: number;
    retries?: number;
    abortSignal?: AbortSignal;
}

export interface AIHttpResponse<T = any> {
    status: number;
    data: T;
    headers: Headers;
}

export class AIHttpClient {
    static async request<T = any>(url: string, options: AIHttpRequestOptions = {}): Promise<AIHttpResponse<T>> {
        const {
            method = 'GET',
            headers = {},
            body,
            timeout = 30000,
            retries = 0,
            abortSignal
        } = options;

        let attempt = 0;
        
        while (attempt <= retries) {
            try {
                const controller = new AbortController();
                const id = setTimeout(() => controller.abort(), timeout);
                
                // If the user provided an abortSignal, tie it to our timeout controller
                if (abortSignal) {
                    abortSignal.addEventListener('abort', () => controller.abort());
                    if (abortSignal.aborted) {
                        controller.abort();
                    }
                }

                const response = await fetch(url, {
                    method,
                    headers: {
                        'Content-Type': 'application/json',
                        ...headers
                    },
                    body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
                    signal: controller.signal
                });

                clearTimeout(id);

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(`HTTP Error ${response.status}: ${errorText}`);
                }

                const contentType = response.headers.get('content-type');
                let data: any;
                if (contentType && contentType.includes('application/json')) {
                    data = await response.json();
                } else {
                    data = await response.text();
                }

                return {
                    status: response.status,
                    data,
                    headers: response.headers
                };
            } catch (error: any) {
                if (attempt === retries) {
                    throw error;
                }
                attempt++;
                // exponential backoff could be added here
                await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
            }
        }
        
        throw new Error('Unreachable');
    }

    static async streamRequest(url: string, options: AIHttpRequestOptions = {}): Promise<ReadableStreamDefaultReader<Uint8Array>> {
        const {
            method = 'POST',
            headers = {},
            body,
            timeout = 30000,
            abortSignal
        } = options;

        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeout);
        
        if (abortSignal) {
            abortSignal.addEventListener('abort', () => controller.abort());
            if (abortSignal.aborted) {
                controller.abort();
            }
        }

        const response = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                ...headers
            },
            body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
            signal: controller.signal
        });

        clearTimeout(id);

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HTTP Stream Error ${response.status}: ${errorText}`);
        }

        if (!response.body) {
            throw new Error('Response body is empty');
        }

        return response.body.getReader();
    }
}
