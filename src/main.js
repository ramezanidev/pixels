import './style.css';
import html2canvas from "html2canvas"

const element = document.getElementById("message");

element.addEventListener("click", (event) => {
  const rect = event.currentTarget.getBoundingClientRect();
  const clickX = event.clientX - rect.left;
  const clickY = event.clientY - rect.top;

  html2canvas(element, { backgroundColor: null, scale: 1 }).then((canvas) => {
    const ctx = canvas.getContext("2d");
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

    const scale = 4;
    const glCanvas = document.createElement("canvas");
    glCanvas.width = canvas.width * scale;
    glCanvas.height = canvas.height * scale;
    glCanvas.style.display = "block";
    document.querySelector("#pixels").appendChild(glCanvas);

    const gl = glCanvas.getContext("webgl") || glCanvas.getContext("experimental-webgl");
    if (!gl) {
      return alert("WebGL not supported!");
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const {
      positions,
      colors,
      velocities,
      delays,
      randomFactors
    } = extractPixelData(pixels, canvas, clickX, clickY);

    const vsSource = `
          attribute vec2 aPosition;
          attribute vec4 aColor;
          attribute vec2 aVelocity;
          attribute float aDelay;
          attribute float aRandomFactor;

          uniform float uTime, uImgWidth, uImgHeight, uCanvasWidth, uCanvasHeight;

          varying vec4 vColor;

          void main() {
            float t = clamp(uTime - aDelay, 0.0, 1.0);
            float ease = 1.0 - pow(1.0 - t, 3.0);
            float offsetX = (uCanvasWidth - uImgWidth) * 0.5;
            float offsetY = (uCanvasHeight - uImgHeight) * 0.5;

            vec2 posInCanvas = vec2(aPosition.x + offsetX, aPosition.y + offsetY);

            vec2 ndc = vec2(
              (posInCanvas.x / uCanvasWidth) * 2.0 - 1.0,
              1.0 - (posInCanvas.y / uCanvasHeight) * 2.0
            );

            vec2 vel = vec2(
              aVelocity.x / uCanvasWidth * 2.0,
              -aVelocity.y / uCanvasHeight * 2.0
            );

            vec2 pos = ndc + vel * ease;

            gl_Position = vec4(pos, 0.0, 1.0);
            gl_PointSize = 1.5;
            float alpha = aColor.a * (1.0 - ease * (0.5 + 0.5 * aRandomFactor));
            vColor = vec4(aColor.rgb, alpha);
          }
        `;

    const fsSource = `
          precision mediump float;
          varying vec4 vColor;
          void main() {
            gl_FragColor = vColor;
          }
        `;

    const prog = createProgram(gl, vsSource, fsSource);
    gl.useProgram(prog);

    createBuffer(gl, prog, positions, "aPosition", 2);
    createBuffer(gl, prog, colors, "aColor", 4);
    createBuffer(gl, prog, velocities, "aVelocity", 2);
    createBuffer(gl, prog, delays, "aDelay", 1);
    createBuffer(gl, prog, randomFactors, "aRandomFactor", 1);

    gl.uniform1f(gl.getUniformLocation(prog, "uImgWidth"), canvas.width);
    gl.uniform1f(gl.getUniformLocation(prog, "uImgHeight"), canvas.height);
    gl.uniform1f(gl.getUniformLocation(prog, "uCanvasWidth"), glCanvas.width);
    gl.uniform1f(gl.getUniformLocation(prog, "uCanvasHeight"), glCanvas.height);

    const uTime = gl.getUniformLocation(prog, "uTime");

    const totalTime = Math.max(...delays) + 0.5;
    let time = 0;
    function render() {
      time += 0.022;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTime, time);
      gl.drawArrays(gl.POINTS, 0, positions.length / 2);
      if (time < totalTime) {
        requestAnimationFrame(render);
      } else {
        glCanvas.remove();
      }
    }
    render();

    element.remove();
  });
});

function extractPixelData(pixels, canvas, clickX, clickY) {
  const positions = [];
  const colors = [];
  const velocities = [];
  const delays = [];
  const randomFactors = [];

  let maxDist = 0;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      const r = pixels[i] / 255;
      const g = pixels[i + 1] / 255;
      const b = pixels[i + 2] / 255;
      const a = pixels[i + 3] / 255;
      if (a > 0) {
        positions.push(x, y);
        colors.push(r, g, b, a);
        randomFactors.push(1);

        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 50 + 30;
        velocities.push(Math.cos(angle) * speed, Math.sin(angle) * speed);

        const dist = Math.hypot(x - clickX, y - clickY);
        delays.push(dist);
        if (dist > maxDist) maxDist = dist;
      }
    }
  }

  for (let i = 0; i < delays.length; i++) {
    delays[i] = (delays[i] / maxDist) * 0.5;
  }

  return {
    positions,
    colors,
    velocities,
    delays,
    randomFactors
  };
}

function createProgram(gl, vsSource, fsSource) {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vertexShader);
  gl.attachShader(prog, fragmentShader);
  gl.linkProgram(prog);
  return prog;
}

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

function createBuffer(gl, prog, data, attr, size) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  const location = gl.getAttribLocation(prog, attr);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
}