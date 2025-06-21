// Partially vibe coded. A lot of manually tuning with the heart scale function
// and how the mouse interacts with the hearts.
(globalThis as any).canvas_2023 = function (canvas: HTMLCanvasElement) {
  const isStandalone = canvas.getAttribute("data-standalone") === "true";
  const config = {
    heartBaseSize: 50,
    heartMaxSize: 100,
    spacing: 150,
    rowSpeed: 0.1,
    heartColor: "#FF90D9",
    heartOpacity: isStandalone ? 0.5 : 0.04,
    mouseInfluenceRadius: 1000,
    heartScaleFunction: (distance: number, radius: number): number => {
      if (distance > radius) return 1;

      const normalizedDistance = distance / radius;
      const scaleFactor = 1 +
        (1 - normalizedDistance) *
          (config.heartMaxSize / config.heartBaseSize - 1);

      return 1 + (scaleFactor - 1) * Math.pow(1 - normalizedDistance, 2);
    },
  };

  const heart = new Path2D(
    "M23.9451 45.3973L20.8672 42.6493C16.9551 39.0174 13.7054 35.8927 11.1181 33.275C8.53056 30.6574 6.46731 28.286 4.92839 26.1608C3.38946 24.0356 2.31772 22.1028 1.71314 20.3624C1.10856 18.6219 0.806274 16.8705 0.806274 15.1081C0.806274 11.4718 2.03118 8.42016 4.481 5.95312C6.93118 3.48608 9.93831 2.25256 13.5024 2.25256C15.5649 2.25256 17.482 2.70142 19.2536 3.59912C21.0255 4.49682 22.5893 5.80674 23.9451 7.52887C25.484 5.73346 27.1059 4.40522 28.8108 3.54416C30.5161 2.6831 32.3751 2.25256 34.3877 2.25256C38.0141 2.25256 41.0551 3.48663 43.5108 5.95477C45.9661 8.42291 47.1938 11.4758 47.1938 15.1136C47.1938 16.8712 46.8823 18.6115 46.2594 20.3343C45.6365 22.0568 44.5648 23.9807 43.0442 26.1059C41.5236 28.231 39.4721 30.6136 36.8896 33.2536C34.3068 35.8936 31.0362 39.0255 27.0779 42.6493L23.9451 45.3973ZM23.9176 38.802C27.6088 35.431 30.6339 32.5547 32.9928 30.173C35.3518 27.7913 37.2091 25.7211 38.5648 23.9624C39.9205 22.2036 40.864 20.6137 41.3953 19.1928C41.9266 17.7715 42.1923 16.4101 42.1923 15.1086C42.1923 12.8768 41.4529 11.0098 39.974 9.50748C38.4952 8.0052 36.6461 7.25406 34.4268 7.25406C32.631 7.25406 30.9572 7.6811 29.4055 8.87193C27.8537 10.0628 25.5389 13.0434 25.5389 13.0434L23.9451 15.3299L22.3512 13.0434C22.3512 13.0434 20.0643 10.2311 18.4638 9.04031C16.8634 7.84948 15.2194 7.25406 13.4991 7.25406C11.2929 7.25406 9.46857 7.98816 8.02602 9.45637C6.58383 10.9246 5.86273 12.8162 5.86273 15.1311C5.86273 16.4784 6.13644 17.8679 6.68386 19.2994C7.23127 20.731 8.18394 22.3333 9.54185 24.1064C10.8998 25.879 12.7329 27.9562 15.0413 30.3379C17.3497 32.7196 20.3084 35.5409 23.9176 38.802Z",
  );

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    console.error("Could not get canvas context");
    return () => {};
  }

  if (isStandalone) {
    canvas.style.backgroundColor = "#2F1C21";
  } else {
    canvas.style.backgroundColor = "transparent";
  }

  let width = canvas.width;
  let height = canvas.height;
  let animationFrameId: number;
  let lastFrameTime = 0;

  let mouseX = width / 2;
  let mouseY = height / 2;

  let offset = config.spacing / 2;

  const updateDimensions = () => {
    width = canvas.width = canvas.clientWidth;
    height = canvas.height = canvas.clientHeight;

    mouseX = width / 2;
    mouseY = height / 2;
  };

  const drawHeart = (x: number, y: number, size: number) => {
    const scale = size / 30;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.fillStyle = config.heartColor;
    ctx.fill(heart);

    ctx.restore();
  };

  const c = 400;
  const h = 40;
  const k = solveForK(c, h);

  const drawHeartGrid = () => {
    ctx.clearRect(0, 0, width, height);

    ctx.globalAlpha = config.heartOpacity;

    const numRows = Math.ceil(height / config.spacing) + 1;

    for (let row = 0; row < numRows; row++) {
      const direction = row % 2 === 0 ? 1 : -1;
      const rowOffset = (offset * direction) % config.spacing;

      const posYInit = row * config.spacing + config.spacing / 2;

      for (
        let posXInit = -config.spacing + rowOffset;
        posXInit < width + config.spacing;
        posXInit += config.spacing
      ) {
        const dx = (posXInit + config.heartBaseSize / 2) - mouseX;
        const dy = (posYInit + config.heartBaseSize / 2) - mouseY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        const pushIntensity = asymmetricBump(distance, h, c, k, 0.00002);

        const pushAngle = Math.atan2(dy, dx);

        const pushDistanceX = pushIntensity * Math.cos(pushAngle);
        const pushDistanceY = pushIntensity * Math.sin(pushAngle);
        const posX = posXInit + pushDistanceX * 1;
        const posY = posYInit + pushDistanceY * 2;

        const scaleFactor = config.heartScaleFunction(
          distance,
          config.mouseInfluenceRadius,
        );
        const heartSize = config.heartBaseSize * scaleFactor;

        if (
          posX > -config.heartMaxSize &&
          posX < width + config.heartMaxSize &&
          posY > -config.heartMaxSize &&
          posY < height + config.heartMaxSize
        ) {
          drawHeart(posX - heartSize / 2, posY - heartSize / 2, heartSize);
        }
      }
    }

    ctx.globalAlpha = 1.0;
  };

  function solveForK(c: number, k: number) {
    // input -> f(x)=h*e^{(-k*(x-c)^{2})}
    // desired result is (0, 0.45). (0, 0) is unsolvable but 0.45px will round down to 0.
    //
    // solution: -\frac{\ln\left(\frac{0.45}{h}\right)}{c^{2}}
    return -Math.log(0.45 / h) / (c * c);
  }

  function asymmetricBump(
    x: number,
    h: number,
    c: number,
    leftK: number,
    rightK: number,
  ) {
    const k = (x <= c) ? leftK : rightK;
    return h * Math.exp(-k * Math.pow(x - c, 2));
  }

  const updateOffset = (elapsed: number) => {
    offset += config.rowSpeed * elapsed;

    if (offset > 1000000) {
      offset -= 1000000;
    }
  };

  const animate = (currentTime: number) => {
    animationFrameId = requestAnimationFrame(animate);

    const elapsed = currentTime - lastFrameTime;
    lastFrameTime = currentTime;

    updateOffset(elapsed * 0.05);

    drawHeartGrid();
  };

  const handleMouseMove = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
  };

  const handleTouchMove = (event: TouchEvent) => {
    if (event.touches.length > 0) {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      mouseX = event.touches[0].clientX - rect.left;
      mouseY = event.touches[0].clientY - rect.top;
    }
  };

  const init = () => {
    window.addEventListener("resize", updateDimensions);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("touchmove", handleTouchMove, { passive: false });

    updateDimensions();

    lastFrameTime = performance.now();
    animationFrameId = requestAnimationFrame(animate);
  };

  init();

  return () => {
    window.removeEventListener("resize", updateDimensions);
    document.removeEventListener("mousemove", handleMouseMove);
    document.removeEventListener("touchmove", handleTouchMove);
    cancelAnimationFrame(animationFrameId);
  };
};
