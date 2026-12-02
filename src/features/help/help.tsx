import type { ReactNode } from "react";
import { PRICE_SHEET_PDF } from "../../lib/config";

type Topic = {
  title: string;
  steps: ReactNode[];
  notes?: { title: string; body: ReactNode }[];
};

export const topics = {
  "get-a-rate": {
    title: "Find a price",
    steps: [
      <>Tap <b>Pickup</b>. Choose where the ride starts.</>,
      <>Choose where the ride ends from the <b>Drop-off</b> list.</>,
      <>Read the large price. Check both stops.</>,
    ],
    notes: [
      { title: "Find a stop faster", body: <>Tap <b>Search</b> and type a few letters, like JFK. Tap the right match. If the stop isn’t listed, tap <b>Use “…”</b> to keep the name you typed.</> },
      { title: "Coming back or taking a bigger car?", body: <>Look under <b>Trip</b>. Turn on <b>Round trip</b> or <b>Minivan / SUV (8 passenger)</b> if shown. For an airport pickup, check for <b>Airport pickup</b>. Check the new total.</> },
      { title: "Going the other way?", body: <>Tap the arrows next to the stops to switch them. Check the price again. An airport pickup fee can change when you switch directions.</> },
      { title: "Two numbers, like $20–$24", body: "That route has a price range. You can share the range or set one price for this ride." },
      { title: "Using the same route again?", body: <>On the quote screen, tap the route under <b>Recent</b> if it’s there.</> },
    ],
  },
  "share-a-price": {
    title: "Send a price",
    steps: [
      <>Check the stops and the total. Tap <b>Share</b> at the bottom.</>,
      <>Pick <b>WhatsApp</b>, <b>Messages</b>, or the app you use.</>,
      <>Choose your coordinator. Tap <b>Send</b>.</>,
    ],
    notes: [
      { title: "It says Copied", body: "Open your chat. Paste the message and send it." },
      { title: "What the coordinator sees", body: "The message includes the price and, when available, the car. The link opens the route, the price, and whether it’s one way or round trip." },
      { title: "Show each charge on the quote", body: <>Tap the three dots next to <b>Share</b>. Tap <b>Adjust price</b>. Turn on <b>Show the breakdown on links</b> if you see it. Tap <b>Done</b>, then <b>Share</b>.</> },
      { title: "Sent the wrong price?", body: "Fix the quote and share it again. Tell the coordinator to use the new message. The old link still shows the old price." },
    ],
  },
  "adjust-a-price": {
    title: "Change a price or add a charge",
    steps: [
      <>On the quote, tap the three dots next to <b>Share</b>.</>,
      <>Tap <b>Adjust price</b>.</>,
      <>Type a new price, or tap <b>Extra charges</b> and pick a charge.</>,
      <>Check the <b>Total</b> at the top. Tap <b>Done</b>.</>,
      <>Tap <b>Share</b> to send the new total.</>,
    ],
    notes: [
      { title: "Toll", body: "Enter one amount for the whole ride. Check what the fare already includes before adding a toll." },
      { title: "Waiting", body: <>For one amount, pick <b>Flat</b>. For an hourly charge, pick <b>Per hour</b>. Enter your rate and set the hours. For less than one hour, use <b>Flat</b>. For example, 30 minutes at $45 an hour is $22.50.</> },
      { title: "Stops", body: <>Enter the <b>Price per stop</b>. Use <b>+</b> or <b>−</b> to set how many stops.</> },
      { title: "Custom", body: "Enter a name and an amount. For example, enter Parking and $10." },
      { title: "Made a mistake?", body: <>Tap <b>Use it</b> under the price field to bring back the starting price. To remove an extra charge, set it to $0 or tap the X if it has one.</> },
    ],
  },
  "no-price": {
    title: "The app says No price",
    steps: [
      <>Check the names under <b>Pickup</b> and <b>Drop-off</b>.</>,
      <>Tap either stop to search again. Pick a match from the list if you see one.</>,
      <>If it still says <b>No price</b>, the app has no price for those stops.</>,
    ],
    notes: [
      { title: "I see Add miles and time", body: <>Tap it to work out a price for this ride.</> },
      { title: "I know the price for this route", body: <>If you see <b>Add this price</b>, use it to add a price to the public list.</> },
      { title: "That route should be there", body: "Message Shimmy. Include the pickup and drop-off you tried." },
    ],
  },
  "flatbush": {
    title: "Find a Flatbush zone price",
    steps: [
      <>Choose <b>Borough Park</b> as your pickup.</>,
      <>In the <b>Drop-off</b> list, tap <b>Flatbush zone fare</b>.</>,
      <>Under <b>Where in the zone</b>, pick the <b>Street or avenue</b> and the <b>Cross street</b>.</>,
      <>Check both streets. Read the price at the top.</>,
    ],
    notes: [
      { title: "I only see Flatbush with a price beside it", body: "That’s a listed fare. Use the zone option when your pickup offers it and you need a price by cross street." },
    ],
  },
  "your-rate": {
    title: "Work out your own rate",
    steps: [
      <>Open a route. Tap <b>Add miles and time</b> if you see it. Otherwise, look for <b>Edit miles and time</b> under the three dots next to <b>Share</b>.</>,
      <>For a full ride, pick <b>By trip</b>. Check the miles, drive time, and price per hour.</>,
      <>Use <b>Extra charges</b> for waiting, tolls, or parking. Fill in <b>Drive back, empty</b> if it’s shown. Check the miles and time for the return drive.</>,
      <>Tap <b>Done</b>. If you see two prices, tap the one you want to send. Then tap <b>Share</b>.</>,
    ],
    notes: [
      { title: "I don’t see Your rate", body: <>This feature needs a signed-in driver account. On the quote screen, tap the circled <b>i</b> at the top. Tap <b>Sign in with Google</b>.</> },
      { title: "I charge by the hour", body: <>Pick <b>By the hour</b>. Enter <b>Miles an hour</b>, <b>Price per hour</b>, and <b>Job time</b>. The hourly rate shown includes gas for those miles.</> },
      { title: "Where did the numbers come from?", body: "They may come from your last job on the route or from the fare list. Check them before sending the quote." },
      { title: "What gets saved?", body: "The price per hour you enter here applies to this ride. Changing miles an hour can update your saved miles an hour." },
      { title: "What is take-home?", body: "It’s the estimated money left after gas, vehicle costs, tolls, and parking." },
    ],
  },
  "suggest-a-price": {
    title: "Suggest a new list price",
    steps: [
      <>Open the route with the price you want to change.</>,
      <>Tap the three dots next to <b>Share</b>. Tap <b>Suggest a price</b>.</>,
      <>Enter the new one-way price, round-trip price, or both. Leave a price blank to keep it as is.</>,
      <>Tap <b>Post</b>.</>,
    ],
    notes: [
      { title: "When does the price change?", body: <>The list updates when the suggestion gets 10 more <b>Agree</b> votes than <b>Disagree</b> votes.</> },
      { title: "It says Price vote", body: "There’s already a suggestion for this route. Open it to see the proposed price and vote." },
      { title: "Posted the wrong price?", body: "Message Shimmy. Include the route and the price you entered." },
    ],
  },
  "vote-on-a-price": {
    title: "Vote on a price",
    steps: [
      <>On the quote screen, tap the circled <b>i</b> at the top.</>,
      <>Tap <b>Open votes</b>. Find the route.</>,
      <>Check the old and new prices. Tap <b>Agree</b> or <b>Disagree</b>.</>,
    ],
    notes: [
      { title: "Tapped the wrong vote?", body: "Tap your vote again to remove it. Tap the other choice to switch." },
      { title: "Too many votes from this phone", body: "Wait and try again later." },
    ],
  },
  "add-a-price": {
    title: "Add a price to the public list",
    steps: [
      <>Pick the <b>Pickup</b> and <b>Drop-off</b>.</>,
      <>Tap <b>Add this price</b> if you see it.</>,
      <>Pick a <b>Category</b>. Use <b>Other</b> if none fits.</>,
      <>Enter the <b>One-way price</b>. Fill in <b>Round-trip price</b> if you have one.</>,
      <>Check both stops and both prices. Tap <b>Publish</b>.</>,
    ],
    notes: [
      { title: "Who can see it?", body: "Drivers can use the price once it’s published. Look for Community price under the total." },
      { title: "I only want to send a price for this ride", body: "Use Adjust price on a quote, or Your rate if it’s available. Publish adds a price to the public list." },
      { title: "Published the wrong price?", body: "Open the route again and suggest a new list price." },
    ],
  },
  "where-prices-come-from": {
    title: "Check where a price came from",
    steps: [
      <>Open the route. Look under the price for <b>fare sheet</b>, <b>formula</b>, or <b>community price</b>.</>,
      <>Tap the circled <b>i</b> at the top of the quote screen.</>,
      <>Tap <b>Price sheets</b> for the original sheets. Read <b>Formula</b> for how the app works out formula prices.</>,
    ],
    notes: [
      { title: "Fare sheet", body: "The price comes from the published fare list. The app lists tolls as included in those prices." },
      { title: "Formula", body: "The app uses a calculation for some routes. It uses route data such as Google Maps miles and time." },
      { title: "Community price", body: "A driver added this route’s price to the public list." },
      { title: "Waiting and late rides", body: <>See the listed rules in <b>About these prices</b>. To add a waiting charge to the quote you send, use <b>Adjust price</b>.</> },
      { title: "The original sheets", body: <a href={PRICE_SHEET_PDF} className="text-tint underline">Open the price sheets PDF</a> },
    ],
  },
  "if-something-goes-wrong": {
    title: "Fix a problem",
    steps: [],
    notes: [
      { title: "Couldn’t load prices", body: <>Check Wi-Fi or mobile data. Tap <b>Try again</b>.</> },
      { title: "Offline · saved prices", body: "You’re using prices already saved on this phone. Reconnect for updates. Your chat app needs a connection to send a message." },
      { title: "Link didn’t save. Share again.", body: <>Check your connection. Tap <b>Share</b> again. If you already sent the old link, tell the coordinator to use the new one.</> },
      { title: "Fare not found", body: "If someone sent you the link, ask them to resend it. If you sent it, open the route and share a fresh link." },
      { title: "A vote or price didn’t go through", body: "Check your connection and try again. If the app says you’ve sent too many, wait and try later." },
      { title: "Still stuck?", body: "Message Shimmy. Include the route, what you tapped, and what the app said. Send a screenshot if you can." },
    ],
  },
} satisfies Record<string, Topic>;

export type TopicId = keyof typeof topics;

export function findTopic(id: string): Topic | undefined {
  return Object.hasOwn(topics, id) ? topics[id as TopicId] : undefined;
}
