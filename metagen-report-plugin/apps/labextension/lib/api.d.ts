export type ParseResult = Record<string, any>;
export declare function apiGet<T>(url: string): Promise<T>;
export declare function apiPost<T>(url: string, body: unknown): Promise<T>;
export declare function apiPostForm<T>(url: string, body: FormData): Promise<T>;
