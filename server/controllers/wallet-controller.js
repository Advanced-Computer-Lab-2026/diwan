import WalletTransaction from '../models/wallet-transaction.js';

const transactionDto = (transaction) => ({
  id: transaction._id,
  type: transaction.type,
  amount: transaction.amount,
  reference: transaction.reference,
  balanceAfter: transaction.balanceAfter,
  createdAt: transaction.createdAt,
});

// GET /api/wallet (Req 89): the logged-in advising student's balance and transaction history
export const getMyWallet = async (req, res) => {
  // authorize('student') already ran; only advising students have a wallet
  if (req.user.studentType !== 'Advising') {
    return res.status(403).json({ message: 'Only advising students have a wallet' });
  }

  try {
    const transactions = await WalletTransaction.find({ studentId: req.user._id }).sort({ createdAt: -1, _id: -1 });
    res.status(200).json({ balance: req.user.walletBalance, transactions: transactions.map(transactionDto) });
  } catch {
    res.status(500).json({ message: 'Could not load your wallet' });
  }
};
