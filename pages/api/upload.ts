import type { NextApiRequest, NextApiResponse } from 'next';
import { promises as fs } from 'fs';
import path from 'path';
import { run as ingestRun } from '@/scripts/ingest-data';

/**
 * API route to handle PDF uploads.
 * Expects a multipart/form-data request with a single file field named "file".
 * The file is saved to the project's "docs" directory and then the ingestion
 * script is executed programmatically so the new document becomes searchable
 * without restarting the server.
 */
export const config = {
  api: {
    bodyParser: false, // Disable Next.js default body parsing to handle multipart data
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    // Parse multipart form using the built‑in FormData API (available in Edge runtime)
    // However, in Node.js we need a helper. We'll use the npm package "formidable"
    // which is already a dependency of Next.js projects for file uploads.
    const { IncomingForm } = await import('formidable');
    const form = new IncomingForm({
      keepExtensions: true,
      multiples: false,
    });

    // Wrap form.parse in a promise
    const parseForm = (): Promise<{ fields: any; files: any }> =>
      new Promise((resolve, reject) => {
        form.parse(req, (err, fields, files) => {
          if (err) reject(err);
          else resolve({ fields, files });
        });
      });

    const { files } = await parseForm();
    const uploaded = files.file;
    if (!uploaded) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Ensure the docs folder exists
    const docsDir = path.join(process.cwd(), 'docs');
    await fs.mkdir(docsDir, { recursive: true });

    // `formidable` versions expose the temporary file path as either `filepath` (v3) or `path` (v2)
    const tempPath: string | undefined = uploaded.filepath ?? uploaded.path;
    if (!tempPath) {
      return res.status(500).json({ error: 'Unable to locate uploaded file on server' });
    }
    const destPath = path.join(docsDir, path.basename(tempPath));
    await fs.copyFile(tempPath, destPath);

    // Run ingestion – this will re‑ingest all PDFs including the newly uploaded one
    await ingestRun();

    return res.status(200).json({ message: 'File uploaded and ingestion completed' });
  } catch (error: any) {
    console.error('Upload error:', error);
    return res.status(500).json({ error: error?.message ?? 'Internal Server Error' });
  }
}
