import { Game } from './game.js';

const canvas = document.getElementById('game');
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

const game = new Game(canvas);
game.init().catch(err => {
  console.error('Error al inicializar el juego:', err);
});
