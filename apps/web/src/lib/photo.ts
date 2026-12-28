/** Phone photos are often over what a server accepts, and nobody needs them that large. Other files stay as they are. */
export async function fit(file: File, max = 3_500_000): Promise<File> {
  if (file.size <= max || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  let best = file;
  for (const side of [2600, 1800]) {
    const scale = Math.min(1, side / Math.max(picture.width, picture.height)), canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
    const to = canvas.getContext("2d");
    if (!to) break;
    to.fillStyle = "#fff"; to.fillRect(0, 0, canvas.width, canvas.height); // a see-through picture would turn black
    to.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    if (made && made.size < best.size) best = new File([made], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
    if (best.size <= max) break;
  }
  picture.close();
  return best;
}
