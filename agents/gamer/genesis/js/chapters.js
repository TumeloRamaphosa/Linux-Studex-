/** Discovery interview chapters — opener + keyword-driven follow-ups (local scripted engine). */
export const CHAPTERS = [
  {
    id: "identity",
    title: "Identity",
    opener:
      "Let's start with identity: what is your company's legal or trading name, and in one sentence, what do you want the world to remember you for?",
    followUps: [
      { keywords: ["brand", "name", "trading", "legal"], question: "Do you operate under one brand globally, or regional names?" },
      { keywords: ["mission", "remember", "purpose", "vision"], question: "How would your best customer describe your purpose in their own words?" },
    ],
  },
  {
    id: "history",
    title: "Company history",
    opener: "How did this company begin — founding story, pivotal moments, and where you are today?",
    followUps: [
      { keywords: ["found", "started", "began", "year"], question: "What year or era marks the real turning point for scale?" },
      { keywords: ["pivot", "change", "crisis", "growth"], question: "What challenge most shaped how you operate now?" },
    ],
  },
  {
    id: "business-model",
    title: "Business model",
    opener: "How do you make money today — revenue streams, pricing logic, and what is not for sale?",
    followUps: [
      { keywords: ["subscription", "recurring", "saas", "retainer"], question: "What portion of revenue is recurring versus one-off?" },
      { keywords: ["margin", "cost", "pricing"], question: "Which offering has the healthiest margin, and why?" },
    ],
  },
  {
    id: "products",
    title: "Products",
    opener: "What do you sell or deliver — flagship offers, bundles, and what is on the roadmap?",
    followUps: [
      { keywords: ["roadmap", "launch", "next"], question: "What is the next product or service you are betting on?" },
      { keywords: ["quality", "different", "unique"], question: "What do customers say only you do well?" },
    ],
  },
  {
    id: "customers",
    title: "Customers",
    opener: "Who are your ideal customers — segments, geographies, and how they find you?",
    followUps: [
      { keywords: ["b2b", "b2c", "enterprise", "smb"], question: "Is your motion primarily B2B, B2C, or mixed — and who signs the cheque?" },
      { keywords: ["churn", "retention", "loyal"], question: "What keeps customers coming back versus switching?" },
    ],
  },
  {
    id: "operations",
    title: "Operations",
    opener: "How does work get done day to day — teams, suppliers, fulfillment, and bottlenecks?",
    followUps: [
      { keywords: ["supply", "vendor", "warehouse", "logistics"], question: "Where is the chain most fragile or most expensive?" },
      { keywords: ["seasonal", "peak", "capacity"], question: "When does demand spike, and how do you staff for it?" },
    ],
  },
  {
    id: "technology",
    title: "Technology",
    opener: "What systems power the business — core stack, integrations, and technical debt you feel?",
    followUps: [
      { keywords: ["erp", "crm", "pos", "shopify", "spreadsheet"], question: "What is the system of record for customers and orders?" },
      { keywords: ["ai", "automation", "manual"], question: "What work still depends on spreadsheets or heroics?" },
    ],
  },
  {
    id: "financial",
    title: "Financial objectives",
    opener: "What financial outcomes matter this year — revenue, profit, runway, or investment themes?",
    followUps: [
      { keywords: ["profit", "ebitda", "margin"], question: "Are you optimising for growth, profitability, or a balance?" },
      { keywords: ["fund", "invest", "loan", "bootstrap"], question: "How do you plan to fund the next stage?" },
    ],
  },
  {
    id: "markets",
    title: "Global markets",
    opener: "Where do you compete or want to compete — regions, channels, and regulatory watch-outs?",
    followUps: [
      { keywords: ["export", "import", "tariff", "border"], question: "Which cross-border steps are hardest today?" },
      { keywords: ["online", "retail", "wholesale", "d2c"], question: "Which channel is growing fastest for you?" },
    ],
  },
  {
    id: "personal",
    title: "Personal preferences",
    opener: "As a leader, how do you like to work with advisors — pace, depth, and channels that suit you?",
    followUps: [
      { keywords: ["email", "call", "async", "meeting"], question: "Do you prefer async written updates or live working sessions?" },
      { keywords: ["detail", "summary", "dashboard"], question: "How much detail do you want in ongoing intelligence briefings?" },
    ],
  },
  {
    id: "workforce",
    title: "Digital workforce",
    opener: "Where could agents or automation help — repetitive work, customer touchpoints, or internal ops?",
    followUps: [
      { keywords: ["support", "chat", "service"], question: "Which customer conversations should stay human-only?" },
      { keywords: ["agent", "bot", "workflow"], question: "What task would you trust an agent to run end-to-end first?" },
    ],
  },
  {
    id: "governance",
    title: "Governance",
    opener: "How do you govern data, risk, and approvals — policies, roles, and non-negotiables?",
    followUps: [
      { keywords: ["privacy", "gdpr", "consent", "data"], question: "What customer data are you unwilling to centralise?" },
      { keywords: ["compliance", "audit", "policy"], question: "Who signs off when AI or automation touches customers?" },
    ],
  },
];

export function chapterById(id) {
  return CHAPTERS.find((c) => c.id === id) ?? CHAPTERS[0];
}

export function chapterIndex(id) {
  return Math.max(0, CHAPTERS.findIndex((c) => c.id === id));
}