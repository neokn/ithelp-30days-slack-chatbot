export function organizeMessages(
    messages: { text: string; user: string; ts: string }[]
): { newMessages: string[], history: { role: 'user' | 'model', content: { text: string }[] }[] } {
    const groups = messages.reduce((g, m) => {
        const lastGroup = g[g.length - 1];
        const role = m.user === process.env['SLACK_BOT_USER_ID'] ? 'model' : 'user';
        m.text = role === 'user' ? `${m.user}@${m.ts}: ${m.text}` : m.text

        if (lastGroup !== undefined && lastGroup.role === role) {
            lastGroup.content.push({
                text: m.text
            });
        } else {
            g.push({
                role: role,
                content: [{ text: m.text }]
            });
        }
        return g;
    }, [] as { role: 'user' | 'model', content: { text: string }[] }[]);

    return {
        newMessages: groups.pop()!.content.map(c => c.text),
        history: groups,
    };
}