export async function apiGet(url) {
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(await res.text());
    }
    return (await res.json());
}
export async function apiPost(url, body) {
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) {
        throw new Error(await res.text());
    }
    return (await res.json());
}
export async function apiPostForm(url, body) {
    const res = await fetch(url, {
        method: 'POST',
        body
    });
    if (!res.ok) {
        throw new Error(await res.text());
    }
    return (await res.json());
}
