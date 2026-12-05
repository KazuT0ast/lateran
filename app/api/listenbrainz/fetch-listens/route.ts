import { fetchLbPayload, mapListen, LbError } from "../lib";

export async function GET() {
    try {
        const payload = await fetchLbPayload("listens?count=7");
        const listens = payload.listens ?? [];

        return Response.json({
            user: payload.user_id,
            newest: payload.latest_listen_ts,
            oldest: payload.oldest_listen_ts,
            tracks: listens.map(mapListen),
        });
    } catch (e) {
        const status = e instanceof LbError ? e.status : 500;
        return Response.json(
            { error: e instanceof Error ? e.message : "Failed to fetch tracks" },
            { status }
        );
    }
}