package ui

import (
	"errors"

	"charm.land/huh/v2"
)

// Ask prompts for a line of text. value holds the default and receives the
// answer.
func Ask(title, description string, value *string, validate func(string) error) error {
	input := huh.NewInput().Title(title).Description(description).Value(value)
	if validate != nil {
		input = input.Validate(validate)
	}
	return ask(input)
}

// Confirm asks a yes/no question and fails with ErrCancelled on "No".
func Confirm(title, description string, yes bool) error {
	if err := ask(huh.NewConfirm().
		Title(title).
		Description(description).
		Affirmative("Yes").
		Negative("No").
		Value(&yes)); err != nil {
		return err
	}
	if !yes {
		return ErrCancelled
	}
	return nil
}

func ask(field huh.Field) error {
	err := huh.NewForm(huh.NewGroup(field)).
		WithTheme(huh.ThemeFunc(huh.ThemeCharm)).
		WithShowHelp(false).
		Run()
	if errors.Is(err, huh.ErrUserAborted) {
		return ErrCancelled
	}
	return err
}
