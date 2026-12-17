export async function cancelPreviousGames(env, chatId, nextGame = "بازی جدید") {
  const id = String(chatId);
  const now = Math.floor(Date.now() / 1000);
  const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  const exists = new Set((tables.results || []).map(row => row.name));
  const jobs = [];
  if (exists.has("dice_games")) jobs.push(env.DB.prepare("UPDATE dice_games SET status='cancelled',updated_at=? WHERE chat_id=? AND status IN ('active','rolling')").bind(now,id));
  if (exists.has("sum_dice_games")) jobs.push(env.DB.prepare("UPDATE sum_dice_games SET status='cancelled' WHERE chat_id=? AND status='active'").bind(id));
  if (exists.has("quiz_sessions")) jobs.push(env.DB.prepare("UPDATE quiz_sessions SET status='cancelled' WHERE chat_id=? AND status='active'").bind(id));
  if (exists.has("quiz_drafts")) jobs.push(env.DB.prepare("DELETE FROM quiz_drafts WHERE chat_id=?").bind(id));
  if (exists.has("active_word_games")) jobs.push(env.DB.prepare("DELETE FROM active_word_games WHERE chat_id=?").bind(id));
  if (exists.has("quiet_timer_games")) jobs.push(env.DB.prepare("UPDATE quiet_timer_games SET status='cancelled',finished_at=? WHERE chat_id=? AND status='active'").bind(now,id));
  if (exists.has("odd_even_votes")) jobs.push(env.DB.prepare("UPDATE odd_even_votes SET status='cancelled' WHERE chat_id=? AND status='waiting'").bind(id));
  if (exists.has("slot_games")) jobs.push(env.DB.prepare("UPDATE slot_games SET status='cancelled' WHERE chat_id=? AND status='open'").bind(id));
  if (exists.has("wheel_sessions")) jobs.push(env.DB.prepare("UPDATE wheel_sessions SET status='cancelled' WHERE chat_id=? AND status='open'").bind(id));
  if (exists.has("arena_sessions")) jobs.push(env.DB.prepare("UPDATE arena_sessions SET status='cancelled',updated_at=? WHERE chat_id=? AND status IN ('open','running')").bind(now,id));
  if (jobs.length) {
    const results = await env.DB.batch(jobs);
    const cancelled = (results || []).reduce((total, result) => total + Number(result?.meta?.changes || 0), 0);
    if (cancelled > 0 && env.BOT_TOKEN) {
      try {
        await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: "✖️ بازی قبلی به‌دلیل شروع «" + nextGame + "» به‌صورت خودکار لغو شد."
          })
        });
      } catch (error) {
        console.log("previous game cancellation notice failed", error?.message || String(error));
      }
    }
    return cancelled;
  }
  return 0;
}
