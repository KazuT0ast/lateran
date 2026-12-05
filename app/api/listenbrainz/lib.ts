export type Listen = {
    inserted_at?: number;
    listened_at?: number; // absent on playing-now listens
    recording_msid?: string; // also absent on playing-now listens
    playing_now?: boolean;
    user_name?: string;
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

// Error that carries the HTTP status the route handler should respond with
export class LbError extends Error {
    status: number;
    constructor(message: string, status = 502) {
        super(message);
        this.status = status;
    }
}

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

export function mapListen(l: Listen) {
    const mb = l.track_metadata.mbid_mapping;
    const info = l.track_metadata.additional_info;

    return {
        // playing-now listens carry playing_now: true; scrobbles don't
        playingNow: Boolean(l.playing_now),
        recordingMsid: l.recording_msid ?? null,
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
}

// Fetches from the ListenBrainz user API and returns the payload object.
// `path` is relative to /1/user/<account>/, e.g. "listens?count=7" or "playing-now".
// noStore: fetch live on every request (use for fast-changing data like playing-now)
export async function fetchLbPayload(path: string, opts: { revalidate?: number; noStore?: boolean } = {}) {
    const token = process.env.LISTENBRAINZ_TOKEN;
    const accountName = process.env.LISTENBRAINZ_ACCOUNT_NAME;

    if (!token || !accountName) {
        throw new LbError("Missing API credentials", 500);
    }

    const response = await fetch(
        `https://api.listenbrainz.org/1/user/${encodeURIComponent(accountName)}/${path}`,
        {
            headers: {
                Authorization: `Token ${token}`,
                Accept: "application/json",
                // required-ish; include contact info or you risk being throttled
                "User-Agent": `lateran-nextjs-app/1.0 ${accountName}`,
            },
            ...(opts.noStore
                ? { cache: "no-store" }
                : // requests with an Authorization header aren't cached by default;
                  // force-cache opts in, and next.revalidate sets the cache lifetime
                  { cache: "force-cache", next: { revalidate: opts.revalidate ?? 30 } }),
        }
    );

    if (!response.ok) {
        throw new LbError(`ListenBrainz response ${response.status}`, 502);
    }

    const body = await response.json();
    return body?.payload ?? {};
}