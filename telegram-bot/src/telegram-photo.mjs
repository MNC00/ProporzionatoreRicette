export async function downloadTelegramPhoto(token, fileId, send = fetch) {
  if (typeof token !== "string" || !/^\d+:[A-Za-z0-9_-]+$/.test(token)
    || typeof fileId !== "string" || !/^[A-Za-z0-9_-]{1,512}$/.test(fileId)) {
    throw new Error("Foto Telegram non valida.");
  }
  const infoResponse = await send(`https://api.telegram.org/bot${token}/getFile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId }),
    redirect: "error"
  });
  if (!infoResponse.ok) throw new Error(`Telegram: impossibile recuperare la foto (HTTP ${infoResponse.status}).`);
  const info = await infoResponse.json();
  const path = info?.result?.file_path;
  if (info?.ok !== true || typeof path !== "string"
    || !/^photos\/[A-Za-z0-9_-]+\.jpg$/.test(path)
    || (info.result.file_size !== undefined && (!Number.isSafeInteger(info.result.file_size)
      || info.result.file_size < 1 || info.result.file_size > 4_000_000))) {
    throw new Error("Telegram: percorso o dimensione della foto non validi.");
  }
  const image = await send(`https://api.telegram.org/file/bot${token}/${path}`, { redirect: "error" });
  if (!image.ok || !image.body) throw new Error("Telegram: download della foto non riuscito.");
  const reader = image.body.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 4_000_000) {
      await reader.cancel();
      throw new Error("Foto troppo grande.");
    }
    chunks.push(value);
  }
  if (!length || (info.result.file_size !== undefined && length !== info.result.file_size)) {
    throw new Error("Telegram: foto incompleta.");
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
