// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Plain ERC-20 demo stablecoin for the workshop. Anyone can mint: testnet only.
contract HackUSD is ERC20 {
    uint256 public constant MAX_MINT = 1_000_000e6;

    error MintTooLarge();

    constructor() ERC20("Hackathon USD", "hUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        if (amount > MAX_MINT) revert MintTooLarge();
        _mint(to, amount);
    }
}
