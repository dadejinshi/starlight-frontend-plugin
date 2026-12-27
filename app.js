(function() {
    // 全局状态
    let currentPage = 'start';
    let selectedFileName = null;
    let pressedKeys = new Set();
    let chinTimeout = null;
    let lastKeyDisplayContent = '';

    // 元素引用
    const pages = {
        start: document.getElementById('page-start'),
        pick: document.getElementById('page-pick'),
        game: document.getElementById('page-game')
    };
    const pluginVersionEl = document.getElementById('pluginVersion');
    const shellVersionEl = document.getElementById('shellVersion');
    const updateTip = document.getElementById('updateTip');
    const fileInput = document.getElementById('fileInput');
    const fileNameDisplay = document.getElementById('fileNameDisplay');
    const btnEnterGame = document.getElementById('btnEnterGame');
    const canvas = document.getElementById('canvas');
    const keyDisplay = document.getElementById('keyDisplay');
    const gameNameDisplay = document.getElementById('gameNameDisplay');
    const gameNameSmall = document.getElementById('gameNameSmall');

    // 标签映射
    const KEY_LABELS = {
        UP: '上', DOWN: '下', LEFT: '左', RIGHT: '右',
        A: 'A', B: 'B', L: 'L', R: 'R',
        SELECT: 'Select', START: 'Start'
    };
    const CHIN_ACTION_LABELS = {
        FAST_FORWARD: '快进',
        SAVE: '存档',
        LOAD: '读档',
        ROTATE: '横竖屏'
    };

    // 初始化
    function init() {
        updateVersions();
        bindEvents();
        switchPage('start');
        updateKeyDisplay();
        window.addEventListener('resize', resizeCanvas);
        resizeCanvas();
    }

    // 版本显示
    function updateVersions() {
        if (window.Shell) {
            pluginVersionEl.textContent = Shell.pluginVersion();
            shellVersionEl.textContent = Shell.shellVersion();
        } else {
            pluginVersionEl.textContent = '预览';
            shellVersionEl.textContent = '预览';
        }
    }

    // 页面切换
    function switchPage(pageName) {
        Object.keys(pages).forEach(name => {
            pages[name].classList.remove('active');
        });
        pages[pageName].classList.add('active');
        currentPage = pageName;
        if (window.Shell) {
            Shell.setPage(pageName);
        }
    }

    // 缩放画布
    function resizeCanvas() {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const scale = Math.min(vw / 412, vh / 915);
        canvas.style.transform = `translate(-50%, -50%) scale(${scale})`;
    }

    // 事件绑定
    function bindEvents() {
        // 启动页
        document.getElementById('btnStartPick').addEventListener('click', () => switchPage('pick'));

        // 选游戏页
        document.getElementById('btnBackStart').addEventListener('click', () => switchPage('start'));
        document.getElementById('btnPickFile').addEventListener('click', pickFile);
        
        if (fileInput) {
            fileInput.addEventListener('change', (e) => {
                if (e.target.files.length > 0) {
                    handleFilePicked(e.target.files[0].name);
                }
            });
        }

        btnEnterGame.addEventListener('click', () => {
            if (selectedFileName) {
                gameNameDisplay.textContent = selectedFileName;
                gameNameSmall.textContent = selectedFileName;
                switchPage('game');
                setTimeout(resizeCanvas, 100);
            }
        });

        // 假游戏页
        document.getElementById('btnBackGame').addEventListener('click', () => switchPage('pick'));

        // 键盘事件绑定
        bindKeyEvents();
        bindChinEvents();
    }

    // 文件选择
    function pickFile() {
        if (window.Shell && typeof Shell.pickFile === 'function') {
            Shell.pickFile();
        } else {
            if (fileInput) {
                fileInput.click();
            }
        }
    }

    function handleFilePicked(name) {
        if (name) {
            selectedFileName = name;
            fileNameDisplay.textContent = name;
            btnEnterGame.disabled = false;
        } else {
            selectedFileName = null;
            fileNameDisplay.textContent = '还没选文件';
            btnEnterGame.disabled = true;
        }
    }

    // 键盘事件处理
    function bindKeyEvents() {
        const keys = document.querySelectorAll('[data-key]');
        keys.forEach(el => {
            const keyName = el.getAttribute('data-key');
            
            el.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                if (el.setPointerCapture) {
                    el.setPointerCapture(e.pointerId);
                }
                pressedKeys.add(keyName);
                el.classList.add('on');
                updateKeyDisplay();
            });

            const removeKey = () => {
                pressedKeys.delete(keyName);
                el.classList.remove('on');
                updateKeyDisplay();
            };

            el.addEventListener('pointerup', removeKey);
            el.addEventListener('pointercancel', removeKey);
            el.addEventListener('pointerleave', removeKey);
            el.addEventListener('lostpointercapture', removeKey);
            
            // 防止长按菜单
            el.addEventListener('contextmenu', (e) => e.preventDefault());
        });
    }

    function updateKeyDisplay() {
        if (pressedKeys.size === 0) {
            if (lastKeyDisplayContent !== 'empty') {
                keyDisplay.textContent = '按任意键';
                keyDisplay.style.fontSize = '32px';
                keyDisplay.style.color = '#4a90e2';
                lastKeyDisplayContent = 'empty';
            }
        } else {
            // 排序保持美观，虽然Set是无序的，但可以排序
            const sortedKeys = Array.from(pressedKeys).sort();
            const displayStr = sortedKeys.map(k => KEY_LABELS[k] || k).join('+');
            if (displayStr !== lastKeyDisplayContent) {
                keyDisplay.textContent = displayStr;
                keyDisplay.style.fontSize = '64px';
                keyDisplay.style.color = '#fff';
                lastKeyDisplayContent = displayStr;
            }
        }
    }

    // 下巴按钮事件
    function bindChinEvents() {
        const btns = document.querySelectorAll('.chin-btn');
        btns.forEach(btn => {
            const action = btn.getAttribute('data-action');
            
            const showAction = (e) => {
                e.preventDefault();
                // 清除之前的定时器
                if (chinTimeout) clearTimeout(chinTimeout);
                
                keyDisplay.textContent = CHIN_ACTION_LABELS[action];
                keyDisplay.style.fontSize = '32px';
                keyDisplay.style.color = '#f5a623';
                lastKeyDisplayContent = 'chin:' + action;
                
                // 1.2秒后恢复（恢复到之前的按键状态或“按任意键”）
                chinTimeout = setTimeout(() => {
                    updateKeyDisplay();
                }, 1200);
            };

            btn.addEventListener('pointerdown', showAction);
            // 不需要pointerup触发，因为定时器会自动恢复
            btn.addEventListener('contextmenu', (e) => e.preventDefault());
        });
    }

    // 全局回调
    window.onFilePicked = function(name) {
        handleFilePicked(name);
    };

    window.onPluginUpdated = function(v) {
        updateTip.classList.remove('hidden');
        updateTip.textContent = '插件已更新到' + v;
        // 假设需要显示提示
    };

    // 启动
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
