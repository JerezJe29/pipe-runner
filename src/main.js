import Phaser from 'phaser';

// ==========================================
// 1. CONFIG & CONSTANTS
// ==========================================

const GAME_WIDTH = 1024;
const GAME_HEIGHT = 768;
const TILE_SIZE = 80;

const CONFIG = {
    tileSize: TILE_SIZE,
    initialSpeed: 1300, 
    minSpeed: 150,      
    speedIncrease: 20,
    // Buffer cols to prevent void
    cols: Math.ceil(GAME_WIDTH / TILE_SIZE) + 8, 
    rows: Math.ceil(GAME_HEIGHT / TILE_SIZE),
};

const DIRS = { UP: 1, RIGHT: 2, DOWN: 4, LEFT: 8 };
const OPPOSITE = { [DIRS.UP]: DIRS.DOWN, [DIRS.DOWN]: DIRS.UP, [DIRS.LEFT]: DIRS.RIGHT, [DIRS.RIGHT]: DIRS.LEFT };
const PIPES = { 1: DIRS.LEFT | DIRS.RIGHT, 2: DIRS.LEFT | DIRS.DOWN };

function getRotatedOpenings(pipeType, rotation) {
    let openings = PIPES[pipeType];
    for (let i = 0; i < rotation; i++) {
        let newOpenings = 0;
        if (openings & DIRS.UP) newOpenings |= DIRS.RIGHT;
        if (openings & DIRS.RIGHT) newOpenings |= DIRS.DOWN;
        if (openings & DIRS.DOWN) newOpenings |= DIRS.LEFT;
        if (openings & DIRS.LEFT) newOpenings |= DIRS.UP;
        openings = newOpenings;
    }
    return openings;
}

// ==========================================
// 2. SCENE: START MENU
// ==========================================

class StartScene extends Phaser.Scene {
    constructor() { super('StartScene'); }

    create() {
        const cx = GAME_WIDTH / 2;
        const cy = GAME_HEIGHT / 2;

        this.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000);
        
        this.add.text(cx, cy - 80, 'PIPE RUNNER', { 
            fontSize: '60px', fontStyle: 'bold', color: '#00ff00', fontFamily: 'Courier' 
        }).setOrigin(0.5);
        
        const sub = this.add.text(cx, cy + 20, 'Tap to Start', { 
            fontSize: '24px', color: '#ffffff', fontFamily: 'Courier' 
        }).setOrigin(0.5);

        // --- LOCAL STORAGE HIGH SCORE ---
        const bestScore = localStorage.getItem('pipeRunnerHighScore') || 0;
        
        this.add.text(cx, cy + 100, `Personal Best: ${bestScore}`, {
            fontSize: '18px', color: '#888888', fontFamily: 'Courier'
        }).setOrigin(0.5);

        this.tweens.add({ targets: sub, alpha: 0, duration: 800, yoyo: true, repeat: -1 });

        this.input.once('pointerdown', () => {
            this.scene.start('GameScene');
        });
    }
}

// ==========================================
// 3. SCENE: GAME OVER
// ==========================================

class GameOverScene extends Phaser.Scene {
    constructor() { super('GameOverScene'); }

    init(data) {
        this.finalScore = data.score || 0;
        this.checkHighScore(this.finalScore);
    }

    checkHighScore(score) {
        const currentBest = parseInt(localStorage.getItem('pipeRunnerHighScore') || '0');
        if (score > currentBest) {
            localStorage.setItem('pipeRunnerHighScore', score);
            console.log("New Local High Score!");
        }
    }

    create() {
        const cx = GAME_WIDTH / 2;
        const cy = GAME_HEIGHT / 2;

        this.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000);

        this.add.text(cx, cy - 80, 'GAME OVER', { 
            fontSize: '70px', color: '#ff4444', fontStyle: 'bold', fontFamily: 'Courier' 
        }).setOrigin(0.5);

        this.add.text(cx, cy, `Final Score: ${this.finalScore}`, { 
            fontSize: '32px', color: '#ffffff', fontFamily: 'Courier' 
        }).setOrigin(0.5);

        const btnBg = this.add.rectangle(cx, cy + 100, 240, 70, 0xffffff).setInteractive({ useHandCursor: true });
        const btnText = this.add.text(cx, cy + 100, 'TRY AGAIN', { 
            fontSize: '28px', color: '#000000', fontStyle: 'bold', fontFamily: 'Courier' 
        }).setOrigin(0.5);

        btnBg.once('pointerdown', () => {
            this.scene.start('StartScene');
        });
    }
}

// ==========================================
// 4. SCENE: MAIN GAME
// ==========================================

class GameScene extends Phaser.Scene {
    constructor() { super('GameScene'); }

    create() {
        this.score = 0;
        this.grid = [];     
        this.gridOffset = 0; 
        this.currentSpeed = CONFIG.initialSpeed;

        this.input.on('pointerdown', this.handleInput, this);
        
        this.scoreText = this.add.text(20, 20, 'Score: 0', { 
            fontSize: '32px', fontFamily: 'Arial', color: '#ffffff', stroke: '#000', strokeThickness: 4
        }).setScrollFactor(0).setDepth(200);

        this.initGrid();
        this.spawnBall();
    }

    update(time, delta) {
        try {
            this.moveBall(delta);
            this.handleInfiniteGen();
        } catch (e) {
            console.error(e);
            this.triggerGameOver();
        }
    }

    triggerGameOver() {
        this.scene.start('GameOverScene', { score: this.score });
    }

    // --- INPUT ---
    handleInput(pointer) {
        const clickedColIndex = Math.floor(pointer.worldX / CONFIG.tileSize);
        const clickedRowIndex = Math.floor(pointer.worldY / CONFIG.tileSize);
        const relativeCol = clickedColIndex - this.gridOffset;

        if (relativeCol >= 0 && relativeCol < this.grid.length) {
            if (!this.grid[relativeCol][clickedRowIndex]) return;
            
            // Prevent rotating under the spider
            if (clickedColIndex === this.ballState.col && clickedRowIndex === this.ballState.row) return;

            const tile = this.grid[relativeCol][clickedRowIndex];
            
            // Cannot rotate Water/Visited pipes
            if (tile.visited) return;

            if (tile) {
                tile.rotation = (tile.rotation + 1) % 4;
                this.tweens.add({ targets: tile.visual, rotation: tile.visual.rotation + (Math.PI / 2), duration: 100 });
            }
        }
    }

    // --- GRID GENERATION ---
    initGrid() {
        for (let x = 0; x < CONFIG.cols; x++) {
            this.addColumn(x);
        }
    }

    addColumn(xIndex) {
        let col = [];
        for (let y = 0; y < CONFIG.rows; y++) {
            let type = Phaser.Math.Between(1, 2); 
            let rotation = Phaser.Math.Between(0, 3);
            const startRow = Math.floor(CONFIG.rows/2);
            // Safe Zone
            if (xIndex < 6 && y === startRow) { type = 1; rotation = 0; }
            let tile = this.createPipeTile(xIndex, y, type, rotation);
            col.push(tile);
        }
        this.grid.push(col);
    }

    createPipeTile(x, y, type, rotation) {
        const size = CONFIG.tileSize;
        const centerX = x * size + size / 2;
        const centerY = y * size + size / 2;
        const container = this.add.container(centerX, centerY);
        
        // 1. Floor
        const bg = this.add.rectangle(0, 0, size, size, 0x1a1a1a);
        
        // 2. 3D Pipe Graphics
        const gfx = this.add.graphics();
        
        // Outline (Black)
        gfx.lineStyle(52, 0x000000); 
        this.drawPipeShape(gfx, type, size);

        // Body (Rusty Metal)
        gfx.lineStyle(46, 0x556655); 
        this.drawPipeShape(gfx, type, size);

        // Highlight (Lighter Metal)
        gfx.lineStyle(10, 0x778877); 
        this.drawPipeShape(gfx, type, size);

        container.add([bg, gfx]);
        container.rotation = rotation * (Math.PI / 2);
        return { x, y, type, rotation, visual: container, visited: false };
    }

    // Helper to draw the shapes so we don't repeat code
    drawPipeShape(gfx, type, size) {
        gfx.beginPath();
        if (type === 1) { 
            // Straight
            gfx.moveTo(-size/2, 0); 
            gfx.lineTo(size/2, 0); 
        } else { 
            // Corner
            gfx.moveTo(-size/2, 0); 
            gfx.lineTo(0, 0); 
            gfx.lineTo(0, size/2); 
        }
        gfx.strokePath();
    }

    handleInfiniteGen() {
        const camRightEdge = this.cameras.main.scrollX + GAME_WIDTH;
        if (this.grid.length === 0) return;
        const lastCol = this.grid[this.grid.length - 1];
        
        if (lastCol[0].x * CONFIG.tileSize < camRightEdge + 400) {
            this.addColumn(lastCol[0].x + 1);
            
            const ballRel = this.ballState.col - this.gridOffset;
            if (ballRel > 6) {
                const removedCol = this.grid.shift();
                removedCol.forEach(t => t.visual.destroy());
                this.gridOffset++;
            }
        }
    }

    // --- SPIDER & MOVEMENT ---
    spawnBall() {
        const startRow = Math.floor(CONFIG.rows / 2);
        const startCol = 4; 
        const tile = this.grid[startCol][startRow];
        tile.visual.rotation = 0; 
        tile.visited = true;

        // Container for Spider Parts
        this.ball = this.add.container(tile.visual.x - CONFIG.tileSize/2, tile.visual.y);

        // 1. Legs
        const legs = this.add.graphics();
        legs.lineStyle(2, 0x000000);
        legs.beginPath();
        // Left Legs
        legs.moveTo(-4, -4); legs.lineTo(-12, -10);
        legs.moveTo(-4, 0);  legs.lineTo(-14, 0);
        legs.moveTo(-4, 4);  legs.lineTo(-12, 10);
        legs.moveTo(-2, 6);  legs.lineTo(-6, 14);
        // Right Legs
        legs.moveTo(4, -4); legs.lineTo(12, -10);
        legs.moveTo(4, 0);  legs.lineTo(14, 0);
        legs.moveTo(4, 4);  legs.lineTo(12, 10);
        legs.moveTo(2, 6);  legs.lineTo(6, 14);
        legs.strokePath();

        // 2. Body
        const body = this.add.circle(0, 0, 9, 0x111111);
        
        // 3. Red Eyes
        const eyes = this.add.circle(0, -4, 2, 0xff0000);

        this.ball.add([legs, body, eyes]);
        this.ball.setDepth(100); // Ensure spider is above pipes

        this.ballState = { col: startCol, row: startRow, entryDir: 'LEFT', exitDir: 'RIGHT', percent: 0.0 };
        this.cameras.main.startFollow(this.ball, true, 0.1, 0.1, -200, 0);
    }

    moveBall(delta) {
        const step = delta / this.currentSpeed;
        this.ballState.percent += step;

        const size = CONFIG.tileSize;
        const cx = (this.ballState.col * size) + (size/2);
        const cy = (this.ballState.row * size) + (size/2);
        
        let tx, ty;
        if (this.ballState.percent < 0.5) {
            const p = this.ballState.percent * 2;
            let sx=cx, sy=cy;
            if (this.ballState.entryDir === 'LEFT') sx -= size/2;
            if (this.ballState.entryDir === 'RIGHT') sx += size/2;
            if (this.ballState.entryDir === 'UP') sy -= size/2;
            if (this.ballState.entryDir === 'DOWN') sy += size/2;
            tx = sx + (cx - sx) * p;
            ty = sy + (cy - sy) * p;
        } else {
            const p = (this.ballState.percent - 0.5) * 2;
            let ex=cx, ey=cy;
            if (this.ballState.exitDir === 'LEFT') ex -= size/2;
            if (this.ballState.exitDir === 'RIGHT') ex += size/2;
            if (this.ballState.exitDir === 'UP') ey -= size/2;
            if (this.ballState.exitDir === 'DOWN') ey += size/2;
            tx = cx + (ex - cx) * p;
            ty = cy + (ey - cy) * p;
        }

        this.ball.x = tx;
        this.ball.y = ty;

        if (this.ballState.percent >= 1.0) this.enterNextTile();
    }

    enterNextTile() {
        this.ballState.percent = 0;
        
        // --- VISUALS: Turn old pipe into WATER ---
        const oldRelCol = this.ballState.col - this.gridOffset;
        if (this.grid[oldRelCol] && this.grid[oldRelCol][this.ballState.row]) {
            const oldTile = this.grid[oldRelCol][this.ballState.row];
            const gfx = oldTile.visual.list[1];
            
            gfx.clear();
            
            // Outline
            gfx.lineStyle(52, 0x000000);
            this.drawPipeShape(gfx, oldTile.type, CONFIG.tileSize);
            
            // Water Body (Blue)
            gfx.lineStyle(46, 0x0055aa); 
            this.drawPipeShape(gfx, oldTile.type, CONFIG.tileSize);
            
            // Water Highlight (Light Blue)
            gfx.lineStyle(10, 0x66ccff); 
            this.drawPipeShape(gfx, oldTile.type, CONFIG.tileSize);
        }

        // Logic Calculation
        let nc = this.ballState.col;
        let nr = this.ballState.row;
        if (this.ballState.exitDir === 'RIGHT') nc++;
        if (this.ballState.exitDir === 'LEFT') nc--;
        if (this.ballState.exitDir === 'DOWN') nr++;
        if (this.ballState.exitDir === 'UP') nr--;

        const rc = nc - this.gridOffset;
        
        if (rc < 0 || rc >= this.grid.length || nr < 0 || nr >= CONFIG.rows || !this.grid[rc][nr]) {
            this.triggerGameOver();
            return;
        }

        const nextTile = this.grid[rc][nr];
        
        if (nextTile.visited) {
            this.triggerGameOver();
            return;
        }

        const moveDir = this.ballState.exitDir;

        if (this.checkPipeConnection(nextTile, moveDir)) {
            this.score++;
            this.scoreText.setText('Score: ' + this.score);
            this.increaseSpeed();

            nextTile.visited = true;

            this.ballState.col = nc;
            this.ballState.row = nr;
            
            if (moveDir === 'RIGHT') this.ballState.entryDir = 'LEFT';
            if (moveDir === 'LEFT') this.ballState.entryDir = 'RIGHT';
            if (moveDir === 'UP') this.ballState.entryDir = 'DOWN';
            if (moveDir === 'DOWN') this.ballState.entryDir = 'UP';

            this.ballState.exitDir = this.getExitDirection(nextTile, this.ballState.entryDir);
        } else {
            this.triggerGameOver();
        }
    }

    increaseSpeed() {
        let boost = CONFIG.speedIncrease;
        if (this.score > 50) boost = boost * 1.5; 
        if (this.score > 100) boost = boost * 2;  

        if (this.currentSpeed > CONFIG.minSpeed) {
            this.currentSpeed -= boost;
            if (this.currentSpeed < CONFIG.minSpeed) this.currentSpeed = CONFIG.minSpeed;
        }
    }

    checkPipeConnection(tile, moveDirString) {
        let moveDir = 0;
        if (moveDirString === 'UP') moveDir = DIRS.UP;
        else if (moveDirString === 'RIGHT') moveDir = DIRS.RIGHT;
        else if (moveDirString === 'DOWN') moveDir = DIRS.DOWN;
        else if (moveDirString === 'LEFT') moveDir = DIRS.LEFT;
        const entrySide = OPPOSITE[moveDir];
        const currentOpenings = getRotatedOpenings(tile.type, tile.rotation);
        return (currentOpenings & entrySide) !== 0;
    }

    getExitDirection(tile, entryDirString) {
        let entrySideBit = 0;
        if (entryDirString === 'UP') entrySideBit = DIRS.UP;
        else if (entryDirString === 'RIGHT') entrySideBit = DIRS.RIGHT;
        else if (entryDirString === 'DOWN') entrySideBit = DIRS.DOWN;
        else if (entryDirString === 'LEFT') entrySideBit = DIRS.LEFT;
        const currentOpenings = getRotatedOpenings(tile.type, tile.rotation);
        const exitBit = currentOpenings ^ entrySideBit;
        if (exitBit === DIRS.UP) return 'UP';
        if (exitBit === DIRS.RIGHT) return 'RIGHT';
        if (exitBit === DIRS.DOWN) return 'DOWN';
        if (exitBit === DIRS.LEFT) return 'LEFT';
        return 'RIGHT';
    }
}

// ==========================================
// 5. CONFIG
// ==========================================

const config = {
    type: Phaser.AUTO,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: '#000000',
    parent: 'app',
    scene: [StartScene, GameScene, GameOverScene], 
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
    }
};

const game = new Phaser.Game(config);