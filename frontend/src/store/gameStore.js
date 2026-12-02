import { create } from 'zustand';

function buildMarkedSets(cards, calledNumbers, autoMark) {
  const calledSet = new Set(calledNumbers);
  const cols = ['B', 'I', 'N', 'G', 'O'];
  return cards.map(({ card }) => {
    const marked = new Set([0]);
    if (autoMark && card) {
      for (const col of cols) {
        for (const num of card[col] || []) {
          if (calledSet.has(num)) marked.add(num);
        }
      }
    }
    return marked;
  });
}

const useGameStore = create((set, get) => ({
  socket: null,
  currentSession: null,
  myCard: null,          // first card (backward compat)
  myCards: [],           // all cards [{card, card_number, card_id}]
  cardNumber: null,
  calledNumbers: [],
  currentNumber: null,
  markedNumbers: new Set(),   // marked for first card
  markedNumbersSets: [],       // one Set per card
  autoMark: true,
  gameStatus: null,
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
    const cards = data.cards || (data.card ? [{ card: data.card, card_number: data.card_number, card_id: null }] : []);
    const markedSets = buildMarkedSets(cards, called, autoMark);

    set({
      currentSession: data.session_id,
      myCard: cards[0]?.card || data.card,
      myCards: cards,
      cardNumber: cards[0]?.card_number || data.card_number,
      calledNumbers: called,
      currentNumber: called.length > 0 ? called[called.length - 1] : null,
      gameStatus: data.status,
      countdown: data.countdown_seconds || 0,
      totalPlayers: data.total_players || 0,
      prizePool: data.prize_pool || 0,
      winnerPrize: data.winner_prize || 0,
      autoMark,
      winner: null,
      markedNumbers: markedSets[0] || new Set([0]),
      markedNumbersSets: markedSets,
    });
  },

  cardAdded: (data) => {
    const { myCards, calledNumbers, autoMark } = get();
    const newCards = data.cards || myCards;
    const markedSets = buildMarkedSets(newCards, calledNumbers, autoMark);
    set({
      myCards: newCards,
      myCard: newCards[0]?.card,
      cardNumber: newCards[0]?.card_number,
      markedNumbersSets: markedSets,
      markedNumbers: markedSets[0] || new Set([0]),
      totalPlayers: data.total_players || get().totalPlayers,
      prizePool: data.prize_pool || get().prizePool,
      winnerPrize: data.winner_prize || get().winnerPrize,
    });
  },

  numberCalled: (data) => {
    const { number, called_numbers } = data;
    const { autoMark, myCards, markedNumbersSets } = get();
    const cols = ['B', 'I', 'N', 'G', 'O'];

    const newSets = myCards.map((item, i) => {
      const newMarked = new Set(markedNumbersSets[i] || [0]);
      if (autoMark && item.card) {
        for (const col of cols) {
          if (item.card[col]?.includes(number)) newMarked.add(number);
        }
      }
      return newMarked;
    });

    set({
      currentNumber: number,
      calledNumbers: called_numbers,
      markedNumbersSets: newSets,
      markedNumbers: newSets[0] || new Set([0]),
    });
  },

  markNumber: (number, cardIndex = 0) => {
    const { markedNumbersSets } = get();
    const newSets = [...markedNumbersSets];
    const s = new Set(newSets[cardIndex] || []);
    if (s.has(number)) s.delete(number); else s.add(number);
    newSets[cardIndex] = s;
    set({ markedNumbersSets: newSets, markedNumbers: newSets[0] });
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
    myCards: [],
    cardNumber: null,
    calledNumbers: [],
    currentNumber: null,
    markedNumbers: new Set(),
    markedNumbersSets: [],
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

