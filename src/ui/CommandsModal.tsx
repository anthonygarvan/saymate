type Props = {
  onClose: () => void
}

const NATO_FILES = [
  { file: 'A', name: 'Alpha' },
  { file: 'B', name: 'Bravo' },
  { file: 'C', name: 'Charlie' },
  { file: 'D', name: 'Delta' },
  { file: 'E', name: 'Echo' },
  { file: 'F', name: 'Foxtrot' },
  { file: 'G', name: 'Golf' },
  { file: 'H', name: 'Hotel' },
]

const COMMANDS = [
  { say: 'echo two to echo four', detail: 'Play a move with NATO file names' },
  { say: 'pawn echo two to echo four', detail: 'Play a move from the physical board' },
  { say: 'knight to foxtrot three', detail: 'Name the piece and destination square' },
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
        <section className="nato-files" aria-label="NATO files">
          <h3>NATO files</h3>
          <ul>
            {NATO_FILES.map((entry) => (
              <li key={entry.file}>
                <strong>{entry.file}</strong>
                <span>{entry.name}</span>
              </li>
            ))}
          </ul>
        </section>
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
