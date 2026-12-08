/**
 * Client half of the image-format-fix bundle.
 *
 * The composer decides that a file is an image from the browser's declared MIME
 * type, and the Host then compares that declaration with the file's magic
 * bytes. A file whose extension lies about its content (JPEG data named .png,
 * a WebP screenshot downloaded as .png) therefore fails admission even though
 * both the bytes and the destination format are valid.
 *
 * This module decorates the browser `fileUpload` service: before an image
 * upload is sent, it sniffs the leading bytes, and
 *   - relabels a supported image whose declared type is wrong (lossless), or
 *   - converts an unsupported but browser-decodable image to PNG, or
 *   - leaves anything else untouched so the Host keeps its own decision.
 */

window.__ModuleLoader__.load({
  id: '@local/image-format-fix',
  factory() {
    /** Mark set on the decorated service so a reload cannot wrap it twice. */
    const DECORATED = Symbol.for('dsh.image-format-fix.decorated')

    /** Image types the Host attachment store accepts. */
    const SUPPORTED = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

    /**
     * ASCII comparison over a byte prefix.
     * @param {Uint8Array} bytes - leading file bytes.
     * @param {number} offset - first byte of the comparison.
     * @param {string} text - expected ASCII text.
     * @returns {boolean} whether the bytes match.
     */
    function matchesAscii(bytes, offset, text) {
      if (bytes.length < offset + text.length) return false
      for (let index = 0; index < text.length; index += 1) {
        if (bytes[offset + index] !== text.charCodeAt(index)) return false
      }
      return true
    }

    /**
     * Identify the container format declared by the file's own bytes.
     * @param {Blob} data - browser file or blob.
     * @returns {Promise<{ type: string, ext: string } | undefined>} detected format, if known.
     */
    async function sniff(data) {
      if (data === null || typeof data !== 'object' || typeof data.slice !== 'function') return undefined
      const head = new Uint8Array(await data.slice(0, 16).arrayBuffer())
      const byte = index => head[index] ?? -1
      if (byte(0) === 0x89 && byte(1) === 0x50 && byte(2) === 0x4e && byte(3) === 0x47
        && byte(4) === 0x0d && byte(5) === 0x0a && byte(6) === 0x1a && byte(7) === 0x0a) {
        return { type: 'image/png', ext: '.png' }
      }
      if (byte(0) === 0xff && byte(1) === 0xd8 && byte(2) === 0xff) return { type: 'image/jpeg', ext: '.jpg' }
      if (matchesAscii(head, 0, 'GIF87a') || matchesAscii(head, 0, 'GIF89a')) return { type: 'image/gif', ext: '.gif' }
      if (matchesAscii(head, 0, 'RIFF') && matchesAscii(head, 8, 'WEBP')) return { type: 'image/webp', ext: '.webp' }
      // Formats the Host does not accept, recognized only to attempt a PNG conversion.
      if (matchesAscii(head, 0, 'BM')) return { type: 'image/bmp', ext: '.bmp' }
      if (matchesAscii(head, 0, 'II*\u0000') || matchesAscii(head, 0, 'MM\u0000*')) return { type: 'image/tiff', ext: '.tiff' }
      if (matchesAscii(head, 4, 'ftyp')) {
        const brand = String.fromCharCode(byte(8), byte(9), byte(10), byte(11))
        if (brand === 'avif' || brand === 'avis') return { type: 'image/avif', ext: '.avif' }
        if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx') return { type: 'image/heic', ext: '.heic' }
        if (brand === 'mif1' || brand === 'msf1') return { type: 'image/heif', ext: '.heif' }
      }
      return undefined
    }

    /**
     * Replace a name's extension with the detected one; leave extension-less and empty names alone.
     * @param {string | undefined} name - original browser file name.
     * @param {string} ext - detected extension including the dot.
     * @returns {string | undefined} corrected name.
     */
    function renameTo(name, ext) {
      if (typeof name !== 'string' || name === '') return name
      const cut = name.lastIndexOf('.')
      const stem = cut > 0 ? name.slice(0, cut) : name
      return `${stem}${ext}`
    }

    /**
     * Re-encode a browser-decodable image as PNG.
     * @param {Blob} data - encoded source bytes.
     * @returns {Promise<Blob | undefined>} PNG bytes, or undefined when the browser cannot decode the source.
     */
    async function toPng(data) {
      if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return undefined
      let bitmap
      try {
        bitmap = await createImageBitmap(data)
      } catch {
        return undefined
      }
      try {
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const context = canvas.getContext('2d')
        if (context === null) return undefined
        context.drawImage(bitmap, 0, 0)
        return await new Promise(resolve => {
          canvas.toBlob(blob => resolve(blob ?? undefined), 'image/png')
        })
      } finally {
        if (typeof bitmap.close === 'function') bitmap.close()
      }
    }

    return {
      inject: ['fileUpload'],
      apply(ctx) {
        const service = ctx.fileUpload
        if (service === undefined || typeof service.uploadImage !== 'function') return
        if (service[DECORATED] === true) return
        const saved = service.uploadImage
        const hadOwn = Object.prototype.hasOwnProperty.call(service, 'uploadImage')
        ctx.effect(() => {
          service[DECORATED] = true
          service.uploadImage = async function repairedUploadImage(sessionId, data, mediaType, name, signal, onProgress) {
            try {
              const actual = await sniff(data)
              if (actual !== undefined && SUPPORTED.has(actual.type)) {
                if (actual.type !== mediaType) {
                  return saved.call(this, sessionId, data, actual.type, renameTo(name, actual.ext), signal, onProgress)
                }
              } else if (actual !== undefined) {
                const converted = await toPng(data)
                if (converted !== undefined) {
                  return saved.call(this, sessionId, converted, 'image/png', renameTo(name, '.png'), signal, onProgress)
                }
              }
            } catch {
              // A sniff or conversion failure must never block the original upload.
            }
            return saved.call(this, sessionId, data, mediaType, name, signal, onProgress)
          }
          return () => {
            if (hadOwn) service.uploadImage = saved
            else delete service.uploadImage
            delete service[DECORATED]
          }
        })
      },
    }
  },
})
