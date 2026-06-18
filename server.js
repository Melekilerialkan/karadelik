const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// Piramit çemberlerinin komşuluk haritası (0'dan 20'ye kadar indeksler)
const neighbors = {
    0: [1, 2],
    1: [0, 2, 3, 4],
    2: [0, 1, 4, 5],
    3: [1, 4, 6, 7],
    4: [1, 2, 3, 5, 7, 8],
    5: [2, 4, 8, 9],
    6: [3, 7, 10, 11],
    7: [3, 4, 6, 8, 11, 12],
    8: [4, 5, 7, 9, 12, 13],
    9: [5, 8, 13, 14],
    10: [6, 11, 15, 16],
    11: [6, 7, 10, 12, 16, 17],
    12: [7, 8, 11, 13, 17, 18],
    13: [8, 9, 12, 14, 18, 19],
    14: [9, 13, 19, 20],
    15: [10, 16],
    16: [10, 11, 15, 17],
    17: [11, 12, 16, 18],
    18: [12, 13, 17, 19],
    19: [13, 14, 18, 20],
    20: [14, 19]
};

let rooms = {};

io.on('connection', (socket) => {
    let currentRoom = null;

    socket.on('joinGame', (playerName) => {
        let roomName = Object.keys(rooms).find(r => rooms[r].players.length === 1);
        
        if (!roomName) {
            roomName = 'room_' + Date.now();
            rooms[roomName] = {
                players: [],
                board: Array(21).fill(null),
                p1NextNum: 1,
                p2NextNum: 1,
                turn: 1
            };
        }

        currentRoom = roomName;
        socket.join(roomName);

        const playerType = rooms[roomName].players.length === 0 ? 1 : 2;
        rooms[roomName].players.push({ id: socket.id, name: playerName, type: playerType });

        socket.emit('initPlayer', { type: playerType, room: roomName });

        if (rooms[roomName].players.length === 2) {
            io.to(roomName).emit('gameStart', {
                players: rooms[roomName].players,
                turn: rooms[roomName].turn
            });
        }
    });

    socket.on('makeMove', ({ circleIndex }) => {
        const room = rooms[currentRoom];
        if (!room) return;

        const player = room.players.find(p => p.id === socket.id);
        if (!player || room.turn !== player.type) return;
        if (room.board[circleIndex] !== null) return;

        let deployedNum = player.type === 1 ? room.p1NextNum : room.p2NextNum;
        if (deployedNum > 10) return;

        room.board[circleIndex] = { player: player.type, val: deployedNum };

        if (player.type === 1) room.p1NextNum++;
        else room.p2NextNum++;

        // İki oyuncu da 10 sayısını yerleştirdiyse (toplam 20 hamle yapıldıysa 1 boş kalır)
        if (room.p1NextNum > 10 && room.p2NextNum > 10) {
            const blackHoleIndex = room.board.findIndex(b => b === null);
            let p1Score = 0;
            let p2Score = 0;

            if (blackHoleIndex !== -1) {
                const adjacentCircles = neighbors[blackHoleIndex];
                adjacentCircles.forEach(idx => {
                    const cell = room.board[idx];
                    if (cell) {
                        if (cell.player === 1) p1Score += cell.val;
                        if (cell.player === 2) p2Score += cell.val;
                    }
                });
            }

            io.to(currentRoom).emit('gameOver', {
                board: room.board,
                blackHoleIndex,
                p1Score,
                p2Score,
                winner: p1Score < p2Score ? 1 : (p2Score < p1Score ? 2 : 0)
            });
            delete rooms[currentRoom];
        } else {
            let nextTurn = room.turn === 1 ? 2 : 1;
            if (nextTurn === 1 && room.p1NextNum > 10) nextTurn = 2;
            if (nextTurn === 2 && room.p2NextNum > 10) nextTurn = 1;
            
            room.turn = nextTurn;

            io.to(currentRoom).emit('updateBoard', {
                board: room.board,
                turn: room.turn,
                p1NextNum: room.p1NextNum,
                p2NextNum: room.p2NextNum
            });
        }
    });

    socket.on('disconnect', () => {
        if (rooms[currentRoom]) {
            io.to(currentRoom).emit('playerLeft');
            delete rooms[currentRoom];
        }
    });
});

server.listen(PORT, () => {
    console.log(`Server ${PORT} portunda aktif.`);
});