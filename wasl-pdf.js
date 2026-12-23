/* One PDF page around one picture, with no library and no network.
   The receipt is drawn on a canvas and the file is that drawing, so what she shares is exactly
   what the page shows. */
(function (global) {
    function bytesFromBase64(b64) {
        var bin = global.atob(b64);
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    function latin1(str) {
        var out = new Uint8Array(str.length);
        for (var i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
        return out;
    }

    /* pageW/pageH are the page in points; imgW/imgH are the picture's own pixels */
    function fromJpeg(dataUrl, pageW, pageH, imgW, imgH) {
        var comma = String(dataUrl).indexOf(',');
        var jpeg = bytesFromBase64(String(dataUrl).slice(comma + 1));
        var W = Math.round(pageW), H = Math.round(pageH);
        var IW = Math.round(imgW), IH = Math.round(imgH);
        var parts = [], offsets = [], len = 0;
        function push(u8) { parts.push(u8); len += u8.length; }
        function str(s) { push(latin1(s)); }
        function obj(n, body) { offsets[n] = len; str(n + ' 0 obj\n' + body + '\nendobj\n'); }

        str('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
        obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
        obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + ']'
             + ' /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
        offsets[4] = len;
        str('4 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + IW + ' /Height ' + IH
            + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '
            + jpeg.length + ' >>\nstream\n');
        push(jpeg);
        str('\nendstream\nendobj\n');
        var content = 'q\n' + W + ' 0 0 ' + H + ' 0 0 cm\n/Im0 Do\nQ\n';
        obj(5, '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream');

        var xref = len;
        var count = 6;
        var x = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
        for (var i = 1; i < count; i++) {
            var off = String(offsets[i] || 0);
            while (off.length < 10) off = '0' + off;
            x += off + ' 00000 n \n';
        }
        str(x);
        str('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

        var out = new Uint8Array(len), at = 0;
        for (var p = 0; p < parts.length; p++) { out.set(parts[p], at); at += parts[p].length; }
        return out;
    }

    global.WASL_PDF = { fromJpeg: fromJpeg };
})(window);
