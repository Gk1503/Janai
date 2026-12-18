import ContactMessage from '../models/ContactMessage.js';
import asyncHandler from '../utils/asyncHandler.js';
import { publishLiveEvent } from '../realtime/publish.js';
import { contactReceivedEvent } from '../realtime/events.js';

export const createContactMessage = asyncHandler(async (req, res) => {
  const { name, email, phone = '', subject, message } = req.body;
  if (![name, email, subject, message].every((value) => typeof value === 'string' && value.trim())) return res.status(400).json({ message: 'Complete all required contact fields.' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  const saved = await ContactMessage.create({ name, email, phone, subject, message });
  publishLiveEvent(contactReceivedEvent(saved));
  res.status(201).json({ message: 'Your message has been sent to Janai.' });
});

export const listContactMessages = asyncHandler(async (req, res) => {
  const messages = await ContactMessage.find().sort({ createdAt: -1 }).limit(300);
  res.json({ messages });
});
