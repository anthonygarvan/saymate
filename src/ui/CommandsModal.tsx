type Props = {
  onClose: () => void
}

const COMMANDS = [
  { say: 'pawn e2 to e4', detail: 'Play a move from the physical board' },
  { say: 'echo two to echo four', detail: 'NATO file names work too, such as Delta or Echo' },
  { say: 'knight to f3', detail: 'Name the piece and destination square' },
  { say: 'repeat', detail: 'Hear the last spoken line again' },
  { say: 'pause game', detail: 'Pause listening' },
  { say: 'start a new game', detail: 'Return to the main menu' },
  { say: 'forfeit', detail: 'Resign the current game' },
  { say: 'undo last move', detail: 'Take back your last move and the reply' },
]

export function CommandsModal({ onClose }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Commands">
      <div className="modal">
        <header>
          <h2>Commands</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </header>
        <ul className="command-list">
          {COMMANDS.map((command) => (
            <li key={command.say}>
              <strong>{command.say}</strong>
              <span>{command.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
