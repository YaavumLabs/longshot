//! Prints the Longshot IDL (same builder as `anchor build`) to stdout.
use anchor_lang_idl::build::IdlBuilder;

fn main() -> anyhow::Result<()> {
    // `cargo run` sets RUSTUP_TOOLCHAIN for its children. anchor-lang-idl 0.1.4
    // then runs `rustup toolchain install` and passes a literal "+{toolchain}"
    // to cargo, which fails. Use the default toolchain instead.
    std::env::remove_var("RUSTUP_TOOLCHAIN");
    let path = std::env::args().nth(1).expect("usage: idlgen <program path>");
    let idl = IdlBuilder::new().program_path(path.into()).resolution(true).build()?;
    println!("{}", serde_json::to_string_pretty(&idl)?);
    Ok(())
}
