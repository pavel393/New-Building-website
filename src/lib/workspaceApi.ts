import { getCachedAccessToken } from './firebase';

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

export interface ServiceEmailMessage {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  isUrgent: boolean;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

function requireToken(explicitToken?: string | null): string {
  const token = explicitToken ?? getCachedAccessToken();
  if (!token) {
    throw new Error('Google Workspace authorization token is missing. Please sign in with Google again.');
  }
  return token;
}

export async function listUpcomingCalendarEvents(
  explicitToken?: string | null
): Promise<CalendarEventSummary[]> {
  const token = requireToken(explicitToken);
  const timeMin = new Date().toISOString();
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('timeMin', timeMin);
  url.searchParams.set('maxResults', '15');
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Calendar read failed (${res.status}): ${body}`);
  }
  const data = await res.json();
  return (data.items ?? []).map((item: any) => ({
    id: item.id,
    summary: item.summary || 'Untitled Reservation',
    start: item.start?.dateTime || item.start?.date || '',
    end: item.end?.dateTime || item.end?.date || '',
    location: item.location || '',
    htmlLink: item.htmlLink || '',
  }));
}

export async function createConferenceCalendarEvent(
  params: {
    summary: string;
    description: string;
    location: string;
    date: string;
    startTime: string;
    endTime: string;
  },
  explicitToken?: string | null
): Promise<{ id: string; htmlLink?: string }> {
  const token = requireToken(explicitToken);
  const startDateTime = `${params.date}T${params.startTime}:00`;
  const endDateTime = `${params.date}T${params.endTime}:00`;

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: params.summary,
        location: params.location,
        description: params.description,
        start: {
          dateTime: startDateTime,
          timeZone: 'America/Los_Angeles',
        },
        end: {
          dateTime: endDateTime,
          timeZone: 'America/Los_Angeles',
        },
      }),
    }
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Calendar event creation failed (${res.status}): ${body}`);
  }
  const created = await res.json();
  return { id: created.id, htmlLink: created.htmlLink };
}

export async function deleteConferenceCalendarEvent(
  eventId: string,
  explicitToken?: string | null
): Promise<void> {
  if (!eventId) return;
  const token = requireToken(explicitToken);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const body = await res.text();
    throw new Error(`Google Calendar cancellation failed (${res.status}): ${body}`);
  }
}

export async function fetchServiceGroupEmails(
  serviceGroupAddress = 'service@thepacificbuilding.com',
  explicitToken?: string | null
): Promise<ServiceEmailMessage[]> {
  const token = requireToken(explicitToken);
  const query = `(${serviceGroupAddress} OR to:${serviceGroupAddress})`;
  const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
  listUrl.searchParams.set('q', query);
  listUrl.searchParams.set('maxResults', '12');

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!listRes.ok) {
    const body = await listRes.text();
    throw new Error(`Gmail queue lookup failed (${listRes.status}): ${body}`);
  }
  const listJson = await listRes.json();
  const messageRefs: { id: string }[] = listJson.messages ?? [];
  if (messageRefs.length === 0) return [];

  const details = await Promise.all(
    messageRefs.slice(0, 10).map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!msgRes.ok) return null;
      const msg = await msgRes.json();
      const headers: { name: string; value: string }[] = msg.payload?.headers ?? [];
      const subject =
        headers.find((h) => h.name.toLowerCase() === 'subject')?.value ||
        'Service Inquiry';
      const from =
        headers.find((h) => h.name.toLowerCase() === 'from')?.value ||
        'Unknown Sender';
      const date =
        headers.find((h) => h.name.toLowerCase() === 'date')?.value || '';
      const snippet = msg.snippet || '';
      const combined = `${subject} ${snippet}`.toLowerCase();
      const isUrgent =
        combined.includes('emergency') ||
        combined.includes('urgent') ||
        combined.includes('leak') ||
        combined.includes('flood') ||
        combined.includes('elevator') ||
        combined.includes('locked out') ||
        combined.includes('power out');
      return {
        id: msg.id,
        subject,
        from,
        date,
        snippet,
        isUrgent,
      } satisfies ServiceEmailMessage;
    })
  );

  return details.filter((d): d is ServiceEmailMessage => d !== null);
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendWorkspaceEmail(
  params: {
    to: string;
    subject: string;
    bodyText: string;
  },
  explicitToken?: string | null
): Promise<{ id: string }> {
  const token = requireToken(explicitToken);
  const rawMessage = [
    `To: ${params.to}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    `Subject: ${params.subject}`,
    '',
    params.bodyText,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodeBase64Url(rawMessage),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${body}`);
  }
  const sent = await res.json();
  return { id: sent.id };
}

export async function searchDriveFiles(
  searchQuery: string,
  explicitToken?: string | null
): Promise<DriveFileSummary[]> {
  const token = requireToken(explicitToken);
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  const cleanTerm = searchQuery.replace(/['\\]/g, '').trim();
  const qParts = ['trashed = false'];
  if (cleanTerm) {
    qParts.push(`name contains '${cleanTerm}'`);
  }
  url.searchParams.set('q', qParts.join(' and '));
  url.searchParams.set(
    'fields',
    'files(id,name,mimeType,modifiedTime,webViewLink)'
  );
  url.searchParams.set('pageSize', '20');
  url.searchParams.set('orderBy', 'modifiedTime desc');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Drive search failed (${res.status}): ${body}`);
  }
  const json = await res.json();
  return json.files ?? [];
}

export async function fetchGoogleDocContent(
  documentId: string,
  explicitToken?: string | null
): Promise<{ title: string; text: string }> {
  const token = requireToken(explicitToken);
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Docs read failed (${res.status}): ${body}`);
  }
  const docJson = await res.json();
  const paragraphs: string[] = [];
  for (const item of docJson.body?.content ?? []) {
    if (item.paragraph?.elements) {
      const line = item.paragraph.elements
        .map((el: any) => el.textRun?.content ?? '')
        .join('')
        .trim();
      if (line) paragraphs.push(line);
    } else if (item.table?.tableRows) {
      for (const row of item.table.tableRows) {
        const cells = (row.tableCells ?? []).map((cell: any) =>
          (cell.content ?? [])
            .map((p: any) =>
              (p.paragraph?.elements ?? [])
                .map((e: any) => e.textRun?.content ?? '')
                .join('')
                .trim()
            )
            .filter(Boolean)
            .join(' ')
        );
        if (cells.some(Boolean)) {
          paragraphs.push(cells.join(' | '));
        }
      }
    }
  }
  return {
    title: docJson.title || 'Google Document',
    text: paragraphs.join('\n\n') || 'This document contains no text paragraphs.',
  };
}
