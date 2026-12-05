type Listen = {
    inserted_at: number;
    listened_at: number;
    recording_msid: string;
    user_name: string;
    track_metadata: {
        artist_name: string;
        track_name: string;
        release_name?: string;
        mbid_mapping?: {
            caa_id?: number;
            caa_release_mbid?: string;
            release_mbid?: string;
            release_group_mbid?: string;
            recording_mbid?: string;
            recording_name?: string;
        };
        additional_info?: {
            artist_names?: string[];
            duration_ms?: number;
            tracknumber?: number;
            submission_client?: string;
        };
    };
};

function formatDuration(ms?: number): string | null {
    if (!ms || ms <= 0) return null;
    const total = Math.round(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function albumArt(l: Listen): string | null {
    const mb = l.track_metadata.mbid_mapping;
    // caa_id is the Cover Art Archive image id; caa_release_mbid is its release
    if (mb?.caa_id && mb.caa_release_mbid) {
        return `https://archive.coverartarchive.org/release-${mb.caa_id}.jpg`;
    }
    // fall back to the front image of the mapped release
    if (mb?.release_mbid) {
        return `https://coverartarchive.org/release/${mb.release_mbid}/front-250`;
    }
    return null;
}

export async function GET() {
    const token = process.env.LISTENBRAINZ_TOKEN
    const accountName = process.env.LISTENBRAINZ_ACCOUNT_NAME

    if (!token || !accountName) {
        return Response.json({ error: "Missing API credentials" }, { status: 500 });
    }

    const limit = 7;

    const url = `https://api.listenbrainz.org/1/user/${encodeURIComponent(accountName)}/listens?count=${limit}`;

    try {
        const response = await fetch(url, {
            headers: {
                Authorization: `Token ${token}`,
                Accept: "application/json",
                // required-ish; include contact info or you risk being throttled
                "User-Agent": `lateran-nextjs-app/1.0 ${accountName}`,
            },
            // requests with an Authorization header aren't cached by default;
            // force-cache opts in, and next.revalidate sets the 30s cache lifetime
            cache: "force-cache",
            next: { revalidate: 30 },
        });

        if (!response.ok) {
            return Response.json({ error: `ListenBrainz response ${response.status}` }, { status: 502 })
        }

        const body: {
            payload?: {
                user_id?: string;
                listens?: Listen[];
                latest_listen_ts?: number;
                oldest_listen_ts?: number;
            };
        } = await response.json();

        const payload = body?.payload ?? {};
        const listens: Listen[] = payload.listens ?? [];

        const tracks = listens.map((l) => {
            const mb = l.track_metadata.mbid_mapping;
            const info = l.track_metadata.additional_info;

            return {
                name: l.track_metadata.track_name ?? "Unknown",
                artist: l.track_metadata.artist_name ?? "Unknown",
                artists: info?.artist_names ?? [],
                album: l.track_metadata.release_name ?? null,
                albumArt: albumArt(l),
                duration: formatDuration(info?.duration_ms),
                trackNumber: info?.tracknumber ?? null,
                listenedAt: l.listened_at
                    ? new Date(l.listened_at * 1000).toISOString()
                    : null,
                isMapped: Boolean(mb),
                releaseUrl: mb?.release_mbid
                    ? `https://musicbrainz.org/release/${mb.release_mbid}`
                    : null,
                recordingUrl: mb?.recording_mbid
                    ? `https://musicbrainz.org/recording/${mb.recording_mbid}`
                    : null,
            };
        });

        return Response.json({
            user: payload.user_id,
            newest: payload.latest_listen_ts,
            oldest: payload.oldest_listen_ts,
            tracks,
        });
    } catch {
        return Response.json({ error: "Failed to fetch tracks" }, { status: 500 });
    }
}
