from chess_core.game import ChessGame, GameStatus


def run_cli() -> None:
    game = ChessGame()
    print("Шахматы запущены. Вводи ход в UCI (e2e4) или SAN (Nf3, O-O).")
    print("Команды: undo — отменить ход, fen — показать FEN, quit — выход.\n")

    while not game.is_game_over():
        print(game.render_ascii())
        if game.board.is_check():
            print("ВНИМАНИЕ: Шах!")
        print(f"Ход: {game.turn_name}")

        user_input = input("> ").strip()
        cmd = user_input.lower()

        if cmd == "quit":
            print("Партия завершена пользователем.")
            return
        if cmd == "fen":
            print(f"FEN: {game.fen}\n")
            continue
        if cmd == "undo":
            if game.undo_move():
                print("Последний ход отменён.\n")
            else:
                print("Отменять нечего — история ходов пуста.\n")
            continue

        result = game.make_move(user_input)
        print(result.message + "\n")

    print(game.render_ascii())
    game_status = game.status()
    if game_status == GameStatus.CHECKMATE:
        winner = "Чёрные" if game.board.turn == chess.WHITE else "Белые"
        print(f"Мат! Победили {winner}.")
    else:
        print(f"Ничья ({game_status.value}).")


if __name__ == "__main__":
    run_cli()