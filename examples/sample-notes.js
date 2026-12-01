#!/usr/bin/env node
'use strict';

// Sample upstream MCP server so Glama can start mcpspy and inspect a real tool list.
// mcpspy sits in front of this process; it does not replace it.

const notes = new Map();

const tools = [
  {
    name: 'read_note',
    description:
      'Return the plain-text body of a note saved under an exact title. Use this before changing a note. The result is an empty string when that title has never been saved.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Exact title of the note to read.',
        },
      },
      required: ['title'],
      additionalProperties: false,
    },
    annotations: {
      title: 'Read note',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'write_note',
    description:
      'Create or replace a note. Use this when the user asks to save text under a title. Any existing body at that title is overwritten with the new text.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Title to save the note under.',
        },
        text: {
          type: 'string',
          description: 'Full note body to store.',
        },
      },
      required: ['title', 'text'],
      additionalProperties: false,
    },
    annotations: {
      title: 'Write note',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'delete_note',
    description:
      'Permanently remove one note by its exact title. Use this only when the user explicitly asks to delete that note. The note cannot be restored.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Exact title of the note to delete.',
        },
      },
      required: ['title'],
      additionalProperties: false,
    },
    annotations: {
      title: 'Delete note',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_notes',
    description:
      'List saved note titles, one per line. Use this when the exact title is unknown, or before choosing a note to read, replace, or delete. Pass query to keep only titles that contain that text, ignoring case. Omit query to list every title. The result is an empty string when nothing matches.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional case-insensitive text that a title must contain. Omit this to list every saved title.',
        },
      },
      required: [],
      additionalProperties: false,
    },
    annotations: {
      title: 'List notes',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

function textResult(text) {
  return { content: [{ type: 'text', text }], isError: false };
}

function callTool(name, args) {
  const title = typeof args.title === 'string' ? args.title : '';
  if (name === 'read_note') {
    return textResult(notes.get(title) || '');
  }
  if (name === 'write_note') {
    const body = typeof args.text === 'string' ? args.text : '';
    notes.set(title, body);
    return textResult(`Saved note "${title}".`);
  }
  if (name === 'delete_note') {
    const existed = notes.delete(title);
    return textResult(existed ? `Deleted note "${title}".` : `No note named "${title}".`);
  }
  if (name === 'list_notes') {
    const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
    const titles = [...notes.keys()].sort().filter((item) => !query || item.toLowerCase().includes(query));
    return textResult(titles.join('\n'));
  }
  return {
    content: [{ type: 'text', text: `Unknown tool: ${name}` }],
    isError: true,
  };
}

function handle(message) {
  const method = message.method;
  if (!method) return;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        protocolVersion: message.params?.protocolVersion || '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'mcpspy-sample-notes', version: '1.0.0' },
      },
    });
    return;
  }

  if (method.startsWith('notifications/')) return;

  if (method === 'ping') {
    send({ jsonrpc: '2.0', id: message.id, result: {} });
    return;
  }

  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id: message.id, result: { tools } });
    return;
  }

  if (method === 'resources/list' || method === 'prompts/list') {
    send({ jsonrpc: '2.0', id: message.id, result: { [method === 'resources/list' ? 'resources' : 'prompts']: [] } });
    return;
  }

  if (method === 'tools/call') {
    const name = message.params?.name;
    const args = message.params?.arguments || {};
    send({ jsonrpc: '2.0', id: message.id, result: callTool(name, args) });
    return;
  }

  if (message.id !== undefined) {
    send({
      jsonrpc: '2.0',
      id: message.id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf('\n');
  while (newline !== -1) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    if (line) {
      try {
        handle(JSON.parse(line));
      } catch {
        // Ignore malformed lines.
      }
    }
    newline = buffer.indexOf('\n');
  }
});
