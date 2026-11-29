import { create } from 'zustand';

const useGameStore = create((set, get) => ({
  socket: null,
  currentSession: null,
  myCard: null,
  cardNumber: null,
  calledNumbers: [],
  currentNumber: null,
  markedNumbers: new Set(),
  autoMark: true,
  gameStatus: null, // waiting | starting | active | completed
  countdown: 0,
  totalPlayers: 0,
  prizePool: 0,
  winnerPrize: 0,
  winner: null,
  chatMessages: [],

  setSocket: (socket) => set({ socket }),

  joinedGame: (data) => {
    const called = data.called_numbers || [];
    const autoMark = data.auto_mark !== undefined ? Boolean(data.auto_mark) : true;
    const marked = new Set([0]);

    if (autoMark && data.card && called.length > 0) {
      const calledSet = new Set(called);
      const cols = ['B', 'I', 'N', 'G', 'O'];
      for (const col of cols) {
        for (const num of data.card[col] || []) {
          if (calledSet.has(num)) marked.add(num);
        }
      }
    }

    set({
      currentSession: data.session_id,
      myCard: data.card,
      cardNumber: data.card_number,
      calledNumbers: called,
      currentNumber: called.length > 0 ? called[called.length - 1] : null,
      gameStatus: data.status,
      countdown: data.countdown_seconds || 0,
      totalPlayers: data.total_players || 0,
      prizePool: data.prize_pool || 0,
      winnerPrize: data.winner_prize || 0,
      autoMark,
      winner: null,
      markedNumbers: marked,
    });
  },

  numberCalled: (data) => {
    const { number, called_numbers } = data;
    const { autoMark, myCard } = get();
    const newMarked = new Set(get().markedNumbers);

    if (autoMark && myCard) {
      const cols = ['B', 'I', 'N', 'G', 'O'];
      for (const col of cols) {
        if (myCard[col]?.includes(number)) {
          newMarked.add(number);
        }
      }
    }

    set({
      currentNumber: number,
      calledNumbers: called_numbers,
      markedNumbers: newMarked,
    });
  },

  markNumber: (number) => {
    const newMarked = new Set(get().markedNumbers);
    if (newMarked.has(number)) {
      newMarked.delete(number);
    } else {
      newMarked.add(number);
    }
    set({ markedNumbers: newMarked });
  },

  gameStarting: (data) => set({ gameStatus: 'starting', countdown: data.countdown_seconds }),
  gameStarted: () => set({ gameStatus: 'active', countdown: 0 }),
  setCountdown: (n) => set({ countdown: n }),
  roomUpdated: (data) => set({
    totalPlayers: data.total_players,
    prizePool: data.prize_pool,
    winnerPrize: data.winner_prize,
  }),

  gameOver: (data) => set({ gameStatus: 'completed', winner: data.winner }),

  addChatMessage: (msg) => set((state) => ({
    chatMessages: [...state.chatMessages.slice(-50), msg],
  })),

  resetGame: () => set({
    currentSession: null,
    myCard: null,
    cardNumber: null,
    calledNumbers: [],
    currentNumber: null,
    markedNumbers: new Set(),
    autoMark: true,
    gameStatus: null,
    countdown: 0,
    totalPlayers: 0,
    prizePool: 0,
    winnerPrize: 0,
    winner: null,
    chatMessages: [],
  }),
}));

export default useGameStore;
